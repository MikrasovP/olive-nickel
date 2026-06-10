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

export interface ToolOutput {
  products: ProductSummary[];
  totalAvailable: number;
  appliedFilters: Record<string, string | number>;
  hint?: string;
}
