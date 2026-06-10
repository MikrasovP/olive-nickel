import { createTool } from '@mastra/core/tools';
import { z } from 'zod';
import { searchProducts, browseCategory } from '../lib/dummyjson-client.js';

// ─── suggestFollowUps tool ────────────────────────────────────────────────────

export const suggestFollowUpsTool = createTool({
  id: 'suggestFollowUps',
  description: `Call this tool ONCE as the FINAL tool call of any turn where you returned product results. Attach 1–3 short follow-up suggestion chips to your answer.
Rules:
- ALWAYS call it after returning product results (including price-fallback results). Call it exactly ONCE per turn, as the very last tool call.
- NEVER call it on refusals, greetings, off-scope declines, or error apologies.
- Each suggestion must be ≤60 characters, phrased as something the user would tap (e.g. "Show best-rated instead", "Anything under $1200?", "Compare the top two").
- Suggestions must be answerable by this catalog (no flights, services, etc.).`,
  inputSchema: z.object({
    suggestions: z
      .array(z.string().max(60))
      .min(1)
      .max(3)
      .describe('1–3 short follow-up prompts the user can tap, each ≤60 characters.'),
  }),
  outputSchema: z.object({
    suggestions: z.array(z.string()),
  }),
  // Pure echo — no side effects. Returns the same array for the UI to render as chips.
  execute: async (input) => {
    return { suggestions: input.suggestions };
  },
});

// ─── showProducts tool ────────────────────────────────────────────────────────

// The trimmed product shape rendered by the web ProductCard. Field names/types
// match ProductSummary in dummyjson-client.ts EXACTLY (the contract the UI
// renders against). discountPercentage is the only optional field; it uses the
// .nullish().transform() convention because OpenAI emits explicit nulls.
const ShowProductSchema = z.object({
  id: z.number(),
  title: z.string(),
  description: z.string(),
  price: z.number(),
  thumbnail: z.string(),
  rating: z.number(),
  discountPercentage: z
    .number()
    .nullish()
    .transform((v) => v ?? undefined),
  category: z.string(),
});

export const showProductsTool = createTool({
  id: 'showProducts',
  description: `Render a product carousel in the UI. This is the ONLY tool whose output the UI displays as product cards — searchProducts and browseCategory are data sources for YOU, not shown to the user.
Rules:
- Call this AFTER retrieving products, with ONLY the items that actually match the user's constraints and intent — never dump raw retrieval results.
- Every product MUST come verbatim from a retrieval tool result in THIS SAME turn. NEVER invent products or include items a retrieval call did not return.
- Display order = your recommendation order. Max 8 items.
- title is a short, user-facing carousel name describing the user's ask (e.g. "Fun picks under $30", "Watches for her"), NOT the API category slug.
- Merge results: when several categories each contribute only 1–2 relevant items, pass them all in ONE call with a descriptive title. For genuinely distinct intents in one request, make one call per intent.`,
  inputSchema: z.object({
    title: z
      .string()
      .max(60)
      .describe('User-facing carousel name describing the user\'s ask (e.g. "Fun picks under $30"). Not an API category slug. Max 60 chars.'),
    products: z
      .array(ShowProductSchema)
      .min(1)
      .max(8)
      .describe('1–8 curated products to display, in recommendation order. Each must come from a retrieval tool result in this same turn.'),
  }),
  outputSchema: z.object({
    title: z.string(),
    products: z.array(ShowProductSchema),
  }),
  // Pure echo — the UI renders a carousel from this exact { title, products }.
  execute: async (input) => {
    return { title: input.title, products: input.products };
  },
});

// All 24 verified category slugs
const CATEGORY_SLUGS = [
  'beauty',
  'fragrances',
  'furniture',
  'groceries',
  'home-decoration',
  'kitchen-accessories',
  'laptops',
  'mens-shirts',
  'mens-shoes',
  'mens-watches',
  'mobile-accessories',
  'motorcycle',
  'skin-care',
  'smartphones',
  'sports-accessories',
  'sunglasses',
  'tablets',
  'tops',
  'vehicle',
  'womens-bags',
  'womens-dresses',
  'womens-jewellery',
  'womens-shoes',
  'womens-watches',
] as const;

const CategoryEnum = z.enum(CATEGORY_SLUGS);

// ─── searchProducts tool ──────────────────────────────────────────────────────

export const searchProductsTool = createTool({
  id: 'searchProducts',
  description: `Search the product catalog by keyword.
IMPORTANT RULES:
- The query MUST be a concrete product noun (e.g., "laptop", "lipstick", "sneakers", "watch").
- NEVER pass intent adjectives like "cheap", "affordable", "cool", "best", or "good" as the query — they return zero results.
- For budget/price-based requests, use browseCategory with sortBy:"price" order:"asc" and maxPrice instead.
- For brand-agnostic category browsing, prefer browseCategory.
- Do not pass \`limit\` unless the user explicitly asks for a specific number of results.`,
  inputSchema: z.object({
    query: z
      .string()
      .describe(
        'Concrete product noun(s) to search for. Examples: "lipstick", "laptop", "running shoes". Never adjectives.',
      ),
    // .nullish(): OpenAI emits explicit null for omitted optional params,
    // which plain .optional() rejects — the tool would fail validation on
    // every call that includes a null. Normalize null → undefined.
    maxPrice: z
      .number()
      .nullish()
      .transform((v) => v ?? undefined)
      .describe('Maximum price filter applied locally after fetching.'),
    minPrice: z
      .number()
      .nullish()
      .transform((v) => v ?? undefined)
      .describe('Minimum price filter applied locally after fetching.'),
    limit: z
      .number()
      .int()
      .min(1)
      .max(20)
      .nullish()
      .transform((v) => v ?? 10)
      .describe('Number of results to return (default 10, max 20). Do not pass unless the user explicitly asks for a specific number of results.'),
  }),
  outputSchema: z.object({
    products: z.array(
      z.object({
        id: z.number(),
        title: z.string(),
        description: z.string(),
        price: z.number(),
        thumbnail: z.string(),
        rating: z.number(),
        discountPercentage: z.number(),
        category: z.string(),
      }),
    ),
    totalAvailable: z.number(),
    appliedFilters: z.record(z.union([z.string(), z.number()])),
    // hint: model-facing instruction channel (UI does not render it).
    hint: z.string().optional(),
    // userNote: short factual end-user-toned line the UI may render verbatim.
    userNote: z.string().optional(),
  }),
  // Mastra 1.x passes the validated input as the first argument.
  execute: async (input) => {
    return searchProducts(input);
  },
});

// ─── browseCategory tool ──────────────────────────────────────────────────────

export const browseCategoryTool = createTool({
  id: 'browseCategory',
  description: `Browse products within a specific category from the catalog.
Use this when the user asks about a category, wants budget/affordable options (sortBy:"price" order:"asc"),
or when searchProducts returns no results.
Available categories: ${CATEGORY_SLUGS.join(', ')}.
Do not pass \`limit\` unless the user explicitly asks for a specific number of results.`,
  inputSchema: z.object({
    category: CategoryEnum.describe('One of the 24 exact category slugs.'),
    // .nullish() everywhere optional: see note in searchProducts — OpenAI
    // sends explicit nulls, plain .optional() rejects them.
    sortBy: z
      .enum(['price', 'rating', 'title'])
      .nullish()
      .transform((v) => v ?? undefined)
      .describe('Sort field. Use "price" with order:"asc" for budget requests.'),
    order: z
      .enum(['asc', 'desc'])
      .nullish()
      .transform((v) => v ?? undefined)
      .describe('Sort direction.'),
    maxPrice: z
      .number()
      .nullish()
      .transform((v) => v ?? undefined)
      .describe('Maximum price filter applied locally after fetching.'),
    minPrice: z
      .number()
      .nullish()
      .transform((v) => v ?? undefined)
      .describe('Minimum price filter applied locally after fetching.'),
    limit: z
      .number()
      .int()
      .min(1)
      .max(20)
      .nullish()
      .transform((v) => v ?? 10)
      .describe('Number of results to return (default 10, max 20). Do not pass unless the user explicitly asks for a specific number of results.'),
  }),
  outputSchema: z.object({
    products: z.array(
      z.object({
        id: z.number(),
        title: z.string(),
        description: z.string(),
        price: z.number(),
        thumbnail: z.string(),
        rating: z.number(),
        discountPercentage: z.number(),
        category: z.string(),
      }),
    ),
    totalAvailable: z.number(),
    appliedFilters: z.record(z.union([z.string(), z.number()])),
    // hint: model-facing instruction channel (UI does not render it).
    hint: z.string().optional(),
    // userNote: short factual end-user-toned line the UI may render verbatim.
    userNote: z.string().optional(),
  }),
  execute: async (input) => {
    return browseCategory(input);
  },
});
