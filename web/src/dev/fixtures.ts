import type { ProductSummary, ToolOutput } from '../types';

export const BASE_PRODUCTS: ProductSummary[] = [
  {
    id: 4,
    title: 'Red Lipstick',
    description:
      'A classic, bold choice for a pop of color. Creamy, pigmented formula with a vibrant, long-lasting finish.',
    price: 12.99,
    thumbnail: 'https://cdn.dummyjson.com/product-images/beauty/red-lipstick/thumbnail.webp',
    rating: 4.36,
    discountPercentage: 19.03,
    category: 'beauty',
  },
  {
    id: 78,
    title: 'Apple MacBook Pro 14 Inch Space Grey',
    description:
      "Powerful and sleek, with Apple's M1 Pro chip for exceptional performance and a Liquid Retina XDR display.",
    price: 1999.99,
    thumbnail:
      'https://cdn.dummyjson.com/product-images/laptops/apple-macbook-pro-14-inch-space-grey/thumbnail.webp',
    rating: 3.65,
    discountPercentage: 9.25,
    category: 'laptops',
  },
  {
    id: 101,
    title: 'Apple AirPods Max Silver',
    description:
      'Premium over-ear headphones with high-fidelity audio, active noise cancellation, and a luxurious design.',
    price: 549.99,
    thumbnail:
      'https://cdn.dummyjson.com/product-images/mobile-accessories/apple-airpods-max-silver/thumbnail.webp',
    rating: 3.47,
    discountPercentage: 13.78,
    category: 'mobile-accessories',
  },
];

// 3-item section fixture.
export const FIXTURE_SMALL: ToolOutput = {
  products: BASE_PRODUCTS,
  totalAvailable: 3,
  appliedFilters: { query: 'lipstick' },
  userNote: 'Top-rated matches — the Red Lipstick is the best value here.',
};

// 12-item section fixture (derive variants from the base set so the carousel
// scrolls and arrows engage). totalAvailable > shown to exercise "showing N of M".
export const TWELVE: ProductSummary[] = Array.from({ length: 12 }, (_, i) => {
  const base = BASE_PRODUCTS[i % BASE_PRODUCTS.length];
  return {
    ...base,
    id: 1000 + i,
    title: `${base.title} (${i + 1})`,
    price: Math.round((base.price * (1 + i * 0.05)) * 100) / 100,
    rating: Math.max(1, Math.min(5, base.rating + ((i % 5) - 2) * 0.2)),
    category: 'laptops',
  };
});

export const FIXTURE_LARGE: ToolOutput = {
  products: TWELVE,
  totalAvailable: 42,
  appliedFilters: { category: 'laptops', sortBy: 'price', order: 'asc', maxPrice: 2500 },
};
