import { z } from 'zod';

const BASE_URL = 'https://dummyjson.com';
const TIMEOUT_MS = 5000;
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
  hint?: string;
};

// ─── HTTP helper ──────────────────────────────────────────────────────────────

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

// ─── Search products ──────────────────────────────────────────────────────────

export async function searchProducts(params: {
  query: string;
  maxPrice?: number;
  minPrice?: number;
  limit?: number;
}): Promise<ToolOutput> {
  const { query, maxPrice, minPrice, limit = 8 } = params;
  const cap = Math.min(limit, 12);
  const appliedFilters: Record<string, string | number> = { query };
  if (minPrice !== undefined) appliedFilters.minPrice = minPrice;
  if (maxPrice !== undefined) appliedFilters.maxPrice = maxPrice;

  const trySearch = async (q: string): Promise<{ products: ProductSummary[]; total: number }> => {
    const url = `${BASE_URL}/products/search?q=${encodeURIComponent(q)}&limit=20&select=${SELECT_FIELDS}`;
    const raw = await fetchJSON(url);
    const parsed = ProductListResponseSchema.parse(raw);
    return { products: parsed.products, total: parsed.total };
  };

  let { products, total } = await trySearch(query);

  // Zero-result fallback: retry with the most concrete single keyword
  if (products.length === 0) {
    const keywords = query.trim().split(/\s+/);
    const fallbackKeyword = keywords[keywords.length - 1]; // last token is usually most concrete
    if (fallbackKeyword && fallbackKeyword !== query) {
      ({ products, total } = await trySearch(fallbackKeyword));
    }
  }

  if (products.length === 0) {
    return {
      products: [],
      totalAvailable: 0,
      appliedFilters,
      hint:
        'No products found for this query. Consider using browseCategory with a relevant category slug, or let the user know this item is not available in the catalog.',
    };
  }

  // Local price filtering
  if (minPrice !== undefined) {
    products = products.filter((p) => p.price >= minPrice);
  }
  if (maxPrice !== undefined) {
    products = products.filter((p) => p.price <= maxPrice);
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
  const { category, sortBy, order, maxPrice, minPrice, limit = 8 } = params;
  const cap = Math.min(limit, 12);
  const appliedFilters: Record<string, string | number> = { category };
  if (sortBy) appliedFilters.sortBy = sortBy;
  if (order) appliedFilters.order = order;
  if (minPrice !== undefined) appliedFilters.minPrice = minPrice;
  if (maxPrice !== undefined) appliedFilters.maxPrice = maxPrice;

  // Over-fetch when price-filtering so we have enough results after local filter
  const fetchLimit = minPrice !== undefined || maxPrice !== undefined ? 20 : cap;

  let url = `${BASE_URL}/products/category/${encodeURIComponent(category)}?limit=${fetchLimit}&select=${SELECT_FIELDS}`;
  if (sortBy) url += `&sortBy=${sortBy}`;
  if (order) url += `&order=${order}`;

  const raw = await fetchJSON(url);
  const parsed = ProductListResponseSchema.parse(raw);
  let products = parsed.products;

  // Local price filtering
  if (minPrice !== undefined) {
    products = products.filter((p) => p.price >= minPrice);
  }
  if (maxPrice !== undefined) {
    products = products.filter((p) => p.price <= maxPrice);
  }

  return {
    products: products.slice(0, cap),
    totalAvailable:
      minPrice === undefined && maxPrice === undefined ? parsed.total : products.length,
    appliedFilters,
  };
}
