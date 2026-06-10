export interface Conversation {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProductSummary {
  id: number;
  title: string;
  description: string;
  price: number;
  thumbnail: string;
  rating: number;
  discountPercentage: number;
  category: string;
}

/**
 * Filters the tools echo back. Any subset of these keys may be present.
 *   query      — free-text search term (searchProducts)
 *   category   — category slug (browseCategory)
 *   sortBy     — 'price' | 'rating' | 'title'
 *   order      — 'asc' | 'desc'
 *   minPrice   — lower price bound
 *   maxPrice   — upper price bound
 */
export interface AppliedFilters {
  query?: string;
  category?: string;
  sortBy?: 'price' | 'rating' | 'title';
  order?: 'asc' | 'desc';
  minPrice?: number;
  maxPrice?: number;
  // Tolerate unknown extras without breaking type-checks.
  [key: string]: string | number | undefined;
}

export interface ToolOutput {
  products: ProductSummary[];
  totalAvailable: number;
  appliedFilters: AppliedFilters;
  /**
   * Short, user-facing factual copy the retrieval tools may attach, e.g.
   * "None under $50 — prices start at $89.99." Rendered above the carousel.
   * (Replaces the former model-facing `hint`, which must never be rendered.)
   */
  userNote?: string;
}

/**
 * Output of the `showProducts` echo tool (Task 4). The agent curates a small,
 * named set to display; output === input. The product shape is the same trimmed
 * `ProductSummary` the retrieval tools emit, so ProductCard rendering is reused.
 *
 * Contract (frozen, server side built in parallel):
 *   part.type === 'tool-showProducts'
 *   when part.state === 'output-available':
 *     part.output === { title: string (≤60 chars), products: ProductSummary[] (1..8) }
 */
export interface ShowProductsOutput {
  /** User-facing carousel name (≤60 chars). */
  title: string;
  /** 1..8 curated products. */
  products: ProductSummary[];
}
