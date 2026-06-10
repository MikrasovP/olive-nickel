import { createTool } from '@mastra/core/tools';
import { z } from 'zod';
import { searchProducts, browseCategory } from '../lib/dummyjson-client.js';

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
- For brand-agnostic category browsing, prefer browseCategory.`,
  inputSchema: z.object({
    query: z
      .string()
      .describe(
        'Concrete product noun(s) to search for. Examples: "lipstick", "laptop", "running shoes". Never adjectives.',
      ),
    maxPrice: z.number().optional().describe('Maximum price filter applied locally after fetching.'),
    minPrice: z.number().optional().describe('Minimum price filter applied locally after fetching.'),
    limit: z
      .number()
      .int()
      .min(1)
      .max(12)
      .optional()
      .default(8)
      .describe('Number of results to return (default 8, max 12).'),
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
    hint: z.string().optional(),
  }),
  execute: async ({ context }) => {
    return searchProducts(context);
  },
});

// ─── browseCategory tool ──────────────────────────────────────────────────────

export const browseCategoryTool = createTool({
  id: 'browseCategory',
  description: `Browse products within a specific category from the catalog.
Use this when the user asks about a category, wants budget/affordable options (sortBy:"price" order:"asc"),
or when searchProducts returns no results.
Available categories: ${CATEGORY_SLUGS.join(', ')}.`,
  inputSchema: z.object({
    category: CategoryEnum.describe('One of the 24 exact category slugs.'),
    sortBy: z
      .enum(['price', 'rating', 'title'])
      .optional()
      .describe('Sort field. Use "price" with order:"asc" for budget requests.'),
    order: z.enum(['asc', 'desc']).optional().describe('Sort direction.'),
    maxPrice: z.number().optional().describe('Maximum price filter applied locally after fetching.'),
    minPrice: z.number().optional().describe('Minimum price filter applied locally after fetching.'),
    limit: z
      .number()
      .int()
      .min(1)
      .max(12)
      .optional()
      .default(8)
      .describe('Number of results to return (default 8, max 12).'),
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
    hint: z.string().optional(),
  }),
  execute: async ({ context }) => {
    return browseCategory(context);
  },
});
