import { z } from 'zod';

const BASE_URL = 'https://dummyjson.com';
const TIMEOUT_MS = 5000;
const RETRY_DELAY_MS = 300;
const FALLBACK_COUNT = 5;
const SELECT_FIELDS = 'id,title,description,price,thumbnail,rating,discountPercentage,category';

export const ProductSummarySchema = z.object({
  id: z.number(),
  title: z.string(),
  description: z.string(),
  price: z.number(),
  thumbnail: z.string(),
  rating: z.number(),
  discountPercentage: z.number(),
  category: z.string(),
});

export type ProductSummary = z.infer<typeof ProductSummarySchema>;

export const ProductListResponseSchema = z.object({
  products: z.array(ProductSummarySchema),
  total: z.number(),
  skip: z.number().optional(),
  limit: z.number().optional(),
});

export type ToolOutput = {
  products: ProductSummary[];
  totalAvailable: number;
  appliedFilters: Record<string, string | number>;
  // hint: model-facing instruction channel (eval-tuned wording — do not soften); UI does not render it.
  hint?: string;
  // userNote: short, factual, end-user-toned line the web UI may render verbatim.
  userNote?: string;
};

/** Fetch JSON from DummyJSON with a 5 s timeout. Throws on failure. */
async function fetchJSON(url: string): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) {
      throw new Error(`DummyJSON HTTP ${res.status}: ${res.statusText}`);
    }
    return res.json();
  } finally {
    clearTimeout(timer);
  }
}

/** Fetch with one retry after RETRY_DELAY_MS. Returns null when both attempts fail. */
async function fetchJSONWithRetry(url: string): Promise<unknown | null> {
  try {
    return await fetchJSON(url);
  } catch {
    await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
    try {
      return await fetchJSON(url);
    } catch {
      return null;
    }
  }
}

type PriceBounds = { minPrice?: number; maxPrice?: number };

/** Keep products within [minPrice, maxPrice] (either bound optional). */
function applyPriceFilter(products: ProductSummary[], { minPrice, maxPrice }: PriceBounds): ProductSummary[] {
  return products.filter(
    (p) => (minPrice === undefined || p.price >= minPrice) && (maxPrice === undefined || p.price <= maxPrice),
  );
}

/**
 * When a price filter eliminates ALL fetched products, return the 5 closest
 * alternatives and a hint/userNote naming the constraint(s).
 */
function buildPriceFilterFallback(
  unfilteredProducts: ProductSummary[],
  minPrice: number | undefined,
  maxPrice: number | undefined,
): { alternatives: ProductSummary[]; hint: string; userNote: string } {
  const cheapest = Math.min(...unfilteredProducts.map((p) => p.price));
  const mostExpensive = Math.max(...unfilteredProducts.map((p) => p.price));
  const byAsc = [...unfilteredProducts].sort((a, b) => a.price - b.price).slice(0, FALLBACK_COUNT);
  const byDesc = [...unfilteredProducts].sort((a, b) => b.price - a.price).slice(0, FALLBACK_COUNT);

  if (minPrice !== undefined && maxPrice !== undefined) {
    return {
      alternatives: byAsc,
      hint: `No products matched the price range ($${minPrice}–$${maxPrice}); closest available prices shown — tell the user explicitly what the actual price range is.`,
      userNote: `None in the $${minPrice}–$${maxPrice} range — prices here run $${cheapest.toFixed(2)}–$${mostExpensive.toFixed(2)}.`,
    };
  }
  if (maxPrice !== undefined) {
    return {
      alternatives: byAsc,
      hint: `No products matched the price constraint (cheapest available is $${cheapest.toFixed(2)}). These are the closest alternatives — tell the user explicitly that none met their requested price and what prices start at.`,
      userNote: `None under $${maxPrice} — prices start at $${cheapest.toFixed(2)}.`,
    };
  }
  return {
    alternatives: byDesc,
    hint: `No products matched the price constraint (most expensive available is $${mostExpensive.toFixed(2)}). These are the closest alternatives — tell the user explicitly that none met their requested price and what prices start at.`,
    userNote: `None over $${minPrice} — the priciest here is $${mostExpensive.toFixed(2)}.`,
  };
}

/** Structured failure returned when DummyJSON is unreachable from tool paths. */
function catalogUnreachable(appliedFilters: Record<string, string | number>): ToolOutput {
  return {
    products: [],
    totalAvailable: 0,
    appliedFilters,
    hint: 'The product catalog is unreachable right now. Apologize briefly and suggest the user retries in a moment. Do not invent products.',
  };
}

/**
 * Apply the price filter, fall back to closest alternatives when it empties the
 * list, and otherwise cap + compute totalAvailable. Shared by both public fns.
 */
function finalize(
  unfilteredProducts: ProductSummary[],
  bounds: PriceBounds,
  cap: number,
  catalogTotal: number,
  appliedFilters: Record<string, string | number>,
): ToolOutput {
  const { minPrice, maxPrice } = bounds;
  const filtered = applyPriceFilter(unfilteredProducts, bounds);

  if (filtered.length === 0 && unfilteredProducts.length > 0) {
    const { alternatives, hint, userNote } = buildPriceFilterFallback(unfilteredProducts, minPrice, maxPrice);
    return { products: alternatives, totalAvailable: alternatives.length, appliedFilters, hint, userNote };
  }

  return {
    products: filtered.slice(0, cap),
    // True catalog total when unfiltered; with a price filter we only know the
    // count within the over-fetched window (DummyJSON can't filter price).
    totalAvailable: minPrice === undefined && maxPrice === undefined ? catalogTotal : filtered.length,
    appliedFilters,
  };
}

/** OpenAI emits explicit null for omitted optional params; treat null as absent. */
function num(v: number | null | undefined): number | undefined {
  return v ?? undefined;
}

export async function searchProducts(params: {
  query: string;
  maxPrice?: number | null;
  minPrice?: number | null;
  limit?: number | null;
}): Promise<ToolOutput> {
  const { query } = params;
  const minPrice = num(params.minPrice);
  const maxPrice = num(params.maxPrice);
  const cap = Math.min(num(params.limit) ?? 10, 20);
  // Always over-fetch ≥ the cap so price filtering has enough candidates.
  const fetchLimit = Math.max(20, cap);

  const appliedFilters: Record<string, string | number> = { query };
  if (minPrice !== undefined) appliedFilters.minPrice = minPrice;
  if (maxPrice !== undefined) appliedFilters.maxPrice = maxPrice;

  const trySearch = async (
    q: string,
  ): Promise<{ products: ProductSummary[]; total: number } | null> => {
    const url = `${BASE_URL}/products/search?q=${encodeURIComponent(q)}&limit=${fetchLimit}&select=${SELECT_FIELDS}`;
    const raw = await fetchJSONWithRetry(url);
    if (raw === null) return null;
    const parsed = ProductListResponseSchema.parse(raw);
    return { products: parsed.products, total: parsed.total };
  };

  const firstResult = await trySearch(query);
  if (firstResult === null) return catalogUnreachable(appliedFilters);
  let { products, total } = firstResult;

  // Zero-result fallback: retry with the most concrete single keyword (last token).
  if (products.length === 0) {
    const keywords = query.trim().split(/\s+/);
    const fallbackKeyword = keywords[keywords.length - 1];
    if (fallbackKeyword && fallbackKeyword !== query) {
      const fallbackResult = await trySearch(fallbackKeyword);
      if (fallbackResult === null) return catalogUnreachable(appliedFilters);
      ({ products, total } = fallbackResult);
    }
  }

  if (products.length === 0) {
    return {
      products: [],
      totalAvailable: 0,
      appliedFilters,
      hint: 'No products found for this query. Consider using browseCategory with a relevant category slug, or let the user know this item is not available in the catalog.',
      userNote: 'No matches for this search.',
    };
  }

  return finalize(products, { minPrice, maxPrice }, cap, total, appliedFilters);
}

export async function browseCategory(params: {
  category: string;
  sortBy?: 'price' | 'rating' | 'title' | null;
  order?: 'asc' | 'desc' | null;
  maxPrice?: number | null;
  minPrice?: number | null;
  limit?: number | null;
}): Promise<ToolOutput> {
  const { category } = params;
  const sortBy = params.sortBy ?? undefined;
  const order = params.order ?? undefined;
  const minPrice = num(params.minPrice);
  const maxPrice = num(params.maxPrice);
  const cap = Math.min(num(params.limit) ?? 10, 20);
  // Always over-fetch ≥ the cap so the local price filter has enough candidates.
  const fetchLimit = Math.max(20, cap);

  const appliedFilters: Record<string, string | number> = { category };
  if (sortBy) appliedFilters.sortBy = sortBy;
  if (order) appliedFilters.order = order;
  if (minPrice !== undefined) appliedFilters.minPrice = minPrice;
  if (maxPrice !== undefined) appliedFilters.maxPrice = maxPrice;

  let url = `${BASE_URL}/products/category/${encodeURIComponent(category)}?limit=${fetchLimit}&select=${SELECT_FIELDS}`;
  if (sortBy) url += `&sortBy=${sortBy}`;
  if (order) url += `&order=${order}`;

  const raw = await fetchJSONWithRetry(url);
  if (raw === null) return catalogUnreachable(appliedFilters);

  const parsed = ProductListResponseSchema.parse(raw);
  return finalize(parsed.products, { minPrice, maxPrice }, cap, parsed.total, appliedFilters);
}
