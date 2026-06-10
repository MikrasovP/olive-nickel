import { ProductSection } from './ProductSection';
import { FollowUpChips } from './FollowUpChips';
import type { ProductSummary, ToolOutput } from '../types';

const BASE_PRODUCTS: ProductSummary[] = [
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
const FIXTURE_SMALL: ToolOutput = {
  products: BASE_PRODUCTS,
  totalAvailable: 3,
  appliedFilters: { query: 'lipstick' },
  userNote: 'Top-rated matches — the Red Lipstick is the best value here.',
};

// 12-item section fixture (derive variants from the base set so the carousel
// scrolls and arrows engage). totalAvailable > shown to exercise "showing N of M".
const TWELVE: ProductSummary[] = Array.from({ length: 12 }, (_, i) => {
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

const FIXTURE_LARGE: ToolOutput = {
  products: TWELVE,
  totalAvailable: 42,
  appliedFilters: { category: 'laptops', sortBy: 'price', order: 'asc', maxPrice: 2500 },
};

function SimulatedMessage({ text, children }: { text?: string; children: React.ReactNode }) {
  return (
    <div className="rounded-card border border-border bg-surface p-5">
      <div className="flex gap-2.5">
        <div className="flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full bg-accent">
          <span className="text-[11px] font-bold text-white">S</span>
        </div>
        <div className="min-w-0 flex-1">
          {text && (
            <p className="prose-chat m-0 mb-1 text-[0.9375rem] leading-relaxed text-text">
              {text}
            </p>
          )}
          {children}
        </div>
      </div>
    </div>
  );
}

function Label({ children, error }: { children: React.ReactNode; error?: boolean }) {
  return (
    <div className="mb-3">
      <code
        className={`rounded border border-border bg-surface-subtle px-2 py-0.5 text-[0.8rem] ${
          error ? 'text-[#c0392b]' : 'text-accent'
        }`}
      >
        {children}
      </code>
    </div>
  );
}

export function WidgetPreview() {
  return (
    <div className="min-h-screen bg-bg p-8 font-sans">
      <div className="mx-auto max-w-[900px]">
        {/* Header */}
        <div className="mb-8">
          <div className="mb-3 inline-block rounded-full border border-[#ffd466] bg-[#fff3cd] px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wider text-[#856404]">
            DEV ONLY — Widget Preview
          </div>
          <h1 className="m-0 mb-1.5 font-display text-[1.75rem] font-bold tracking-tight text-text">
            Product Carousel Preview
          </h1>
          <p className="m-0 text-[0.9rem] text-muted">
            Carousel sections rendered with fixture data — small (3 items), large
            (12 items, scrolls), and the loading skeleton.
          </p>
        </div>

        {/* Section: small carousel (3 items) */}
        <section className="mb-10">
          <Label>tool-searchProducts · 3 items</Label>
          <SimulatedMessage text="Here are some great options I found for you:">
            <ProductSection state="output-available" output={FIXTURE_SMALL} />
          </SimulatedMessage>
        </section>

        {/* Section: large carousel (12 items, scrollable) */}
        <section className="mb-10">
          <Label>tool-browseCategory · 12 items (hover to reveal arrows)</Label>
          <SimulatedMessage text="I found a wide range of laptops sorted by price:">
            <ProductSection state="output-available" output={FIXTURE_LARGE} />
          </SimulatedMessage>
        </section>

        {/* Section: follow-up suggestion chips */}
        <section className="mb-10">
          <Label>tool-suggestFollowUps · chips</Label>
          <SimulatedMessage text="The MacBook Pro is a strong pick for performance-heavy work.">
            <FollowUpChips
              suggestions={[
                'Show cheaper alternatives',
                'Compare battery life',
                'What about gaming laptops?',
              ]}
              onSelect={() => undefined}
            />
          </SimulatedMessage>
        </section>

        {/* Section: skeleton */}
        <section className="mb-10">
          <Label>input-streaming (skeleton)</Label>
          <SimulatedMessage>
            <ProductSection state="input-streaming" />
          </SimulatedMessage>
        </section>

        {/* Section: error */}
        <section className="mb-10">
          <Label error>output-error</Label>
          <SimulatedMessage>
            <ProductSection
              state="output-error"
              errorText="Failed to reach product search API."
            />
          </SimulatedMessage>
        </section>

        {/* Back link */}
        <a
          href="/"
          className="inline-flex items-center gap-1.5 text-[0.875rem] font-medium text-accent hover:underline"
        >
          ← Back to app
        </a>
      </div>
    </div>
  );
}
