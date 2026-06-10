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
  hint?: string;
}
