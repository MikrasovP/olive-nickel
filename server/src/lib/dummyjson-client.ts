import { z } from 'zod';

const BASE_URL = 'https://dummyjson.com';
const TIMEOUT_MS = 5000;
const RETRY_DELAY_MS = 300;
const SELECT_FIELDS = 'id,title,description,price,thumbnail,rating,discountPercentage,category';

// ─── Schemas ──────────────────────────────────────────────────────────────────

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
  /**
   * Model-facing instruction channel. Written as INSTRUCTIONS TO THE MODEL
   * (e.g. "tell the user explicitly that none met their requested price").
   * The web UI does NOT render this — it steers the model's behavior/text.
   * Evals are tuned around its wording; do not soften it.
   */
  hint?: string;
  /**
   * Optional short, factual, end-user-toned sentence the web UI MAY render
   * verbatim (no imperatives). Distinct from `hint`, which is for the model.
   */
  userNote?: string;
};

// ─── HTTP helper ──────────────────────────────────────────────────────────────

/**
 * Fetch JSON from DummyJSON with a 5 s timeout.
 * Throws on failure — used by the internal retry wrapper and by the
 * check:api script (which tolerates throws).
 */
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

/**
 * Fetch with one automatic retry after RETRY_DELAY_MS on failure.
 *
 * Used by the tool execute paths. Returns null when both attempts fail so
 * callers can return a structured failure instead of throwing into the tool
 * pipeline (which would produce an unguided agent error).
 */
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

/**
 * When a price filter eliminates ALL fetched products, return the 5 closest
 * alternatives (cheapest ascending) and a hint that names the constraint(s).
 * When both bounds are set the hint names the full range so the model can relay it.
 */
function buildPriceFilterFallback(
  unfilteredProducts: ProductSummary[],
  minPrice: number | undefined,
  maxPrice: number | undefined,
): { alternatives: ProductSummary[]; hint: string; userNote: string } {
  const FALLBACK_COUNT = 5;

  let alternatives: ProductSummary[];
  let hint: string;
  // userNote: short, factual, end-user-toned — no imperatives. The web UI may
  // render it verbatim; the model also has the (model-facing) hint to act on.
  let userNote: string;

  if (minPrice !== undefined && maxPrice !== undefined) {
    // Both bounds — return cheapest ascending (closest to the bottom of the range).
    alternatives = [...unfilteredProducts]
      .sort((a, b) => a.price - b.price)
      .slice(0, FALLBACK_COUNT);
    const cheapest = Math.min(...unfilteredProducts.map((p) => p.price));
    const mostExpensive = Math.max(...unfilteredProducts.map((p) => p.price));
    hint = `No products matched the price range ($${minPrice}–$${maxPrice}); closest available prices shown — tell the user explicitly what the actual price range is.`;
    userNote = `None in the $${minPrice}–$${maxPrice} range — prices here run $${cheapest.toFixed(2)}–$${mostExpensive.toFixed(2)}.`;
  } else if (maxPrice !== undefined) {
    // maxPrice only — return cheapest ascending (closest to what the caller wanted).
    alternatives = [...unfilteredProducts]
      .sort((a, b) => a.price - b.price)
      .slice(0, FALLBACK_COUNT);
    const cheapest = Math.min(...unfilteredProducts.map((p) => p.price));
    hint = `No products matched the price constraint (cheapest available is $${cheapest.toFixed(2)}). These are the closest alternatives — tell the user explicitly that none met their requested price and what prices start at.`;
    userNote = `None under $${maxPrice} — prices start at $${cheapest.toFixed(2)}.`;
  } else {
    // minPrice only — return most expensive descending (closer to what the caller wanted).
    alternatives = [...unfilteredProducts]
      .sort((a, b) => b.price - a.price)
      .slice(0, FALLBACK_COUNT);
    const mostExpensive = Math.max(...unfilteredProducts.map((p) => p.price));
    hint = `No products matched the price constraint (most expensive available is $${mostExpensive.toFixed(2)}). These are the closest alternatives — tell the user explicitly that none met their requested price and what prices start at.`;
    userNote = `None over $${minPrice} — the priciest here is $${mostExpensive.toFixed(2)}.`;
  }

  return { alternatives, hint, userNote };
}

/** Structured failure returned when DummyJSON is unreachable from tool paths. */
function catalogUnreachable(
  appliedFilters: Record<string, string | number>,
): ToolOutput {
  return {
    products: [],
    totalAvailable: 0,
    appliedFilters,
    hint: 'The product catalog is unreachable right now. Apologize briefly and suggest the user retries in a moment. Do not invent products.',
  };
}

// ─── Search products ──────────────────────────────────────────────────────────

export async function searchProducts(params: {
  query: string;
  maxPrice?: number;
  minPrice?: number;
  limit?: number;
}): Promise<ToolOutput> {
  const { query, maxPrice, minPrice, limit = 10 } = params;
  const cap = Math.min(limit, 20);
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
  if (firstResult === null) {
    return catalogUnreachable(appliedFilters);
  }
  let { products, total } = firstResult;

  // Zero-result fallback: retry with the most concrete single keyword
  if (products.length === 0) {
    const keywords = query.trim().split(/\s+/);
    const fallbackKeyword = keywords[keywords.length - 1]; // last token is usually most concrete
    if (fallbackKeyword && fallbackKeyword !== query) {
      const fallbackResult = await trySearch(fallbackKeyword);
      if (fallbackResult === null) {
        return catalogUnreachable(appliedFilters);
      }
      ({ products, total } = fallbackResult);
    }
  }

  if (products.length === 0) {
    return {
      products: [],
      totalAvailable: 0,
      appliedFilters,
      hint:
        'No products found for this query. Consider using browseCategory with a relevant category slug, or let the user know this item is not available in the catalog.',
      userNote: 'No matches for this search.',
    };
  }

  // Keep unfiltered set for fallback before applying price filters
  const unfilteredProducts = products;

  // Local price filtering
  if (minPrice !== undefined) {
    products = products.filter((p) => p.price >= minPrice);
  }
  if (maxPrice !== undefined) {
    products = products.filter((p) => p.price <= maxPrice);
  }

  // Price-filter fallback: when the filter eliminated ALL fetched products,
  // return the 5 closest alternatives instead of an empty list.
  if (products.length === 0 && unfilteredProducts.length > 0) {
    const { alternatives, hint, userNote } = buildPriceFilterFallback(unfilteredProducts, minPrice, maxPrice);
    return {
      products: alternatives,
      totalAvailable: alternatives.length,
      appliedFilters,
      hint,
      userNote,
    };
  }

  return {
    products: products.slice(0, cap),
    // True catalog total when unfiltered; with a price filter we only know
    // the count within the over-fetched window (DummyJSON can't filter price).
    totalAvailable:
      minPrice === undefined && maxPrice === undefined ? total : products.length,
    appliedFilters,
  };
}

// ─── Browse category ──────────────────────────────────────────────────────────

export async function browseCategory(params: {
  category: string;
  sortBy?: 'price' | 'rating' | 'title';
  order?: 'asc' | 'desc';
  maxPrice?: number;
  minPrice?: number;
  limit?: number;
}): Promise<ToolOutput> {
  const { category, sortBy, order, maxPrice, minPrice, limit = 10 } = params;
  const cap = Math.min(limit, 20);
  const appliedFilters: Record<string, string | number> = { category };
  if (sortBy) appliedFilters.sortBy = sortBy;
  if (order) appliedFilters.order = order;
  if (minPrice !== undefined) appliedFilters.minPrice = minPrice;
  if (maxPrice !== undefined) appliedFilters.maxPrice = maxPrice;

  // Always over-fetch ≥ the cap; when price-filtering use at least 20 so the
  // local filter has enough candidates.
  const fetchLimit = Math.max(20, cap);

  let url = `${BASE_URL}/products/category/${encodeURIComponent(category)}?limit=${fetchLimit}&select=${SELECT_FIELDS}`;
  if (sortBy) url += `&sortBy=${sortBy}`;
  if (order) url += `&order=${order}`;

  const raw = await fetchJSONWithRetry(url);
  if (raw === null) {
    return catalogUnreachable(appliedFilters);
  }

  const parsed = ProductListResponseSchema.parse(raw);
  let products = parsed.products;

  // Keep unfiltered set for fallback before applying price filters
  const unfilteredProducts = products;

  // Local price filtering
  if (minPrice !== undefined) {
    products = products.filter((p) => p.price >= minPrice);
  }
  if (maxPrice !== undefined) {
    products = products.filter((p) => p.price <= maxPrice);
  }

  // Price-filter fallback: when the filter eliminated ALL fetched products,
  // return the 5 closest alternatives instead of an empty list.
  if (products.length === 0 && unfilteredProducts.length > 0) {
    const { alternatives, hint, userNote } = buildPriceFilterFallback(unfilteredProducts, minPrice, maxPrice);
    return {
      products: alternatives,
      totalAvailable: alternatives.length,
      appliedFilters,
      hint,
      userNote,
    };
  }

  return {
    products: products.slice(0, cap),
    totalAvailable:
      minPrice === undefined && maxPrice === undefined ? parsed.total : products.length,
    appliedFilters,
  };
}
