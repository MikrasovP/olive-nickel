import { ProductCarousel, CARD_WIDTH_REM } from './ProductCarousel';
import { buildSectionHeader } from '../lib/productSection';
import type { ToolOutput } from '../types';

interface CarouselSkeletonProps {
  count?: number;
}

// Shimmer blocks use border/border-strong tokens: anything lighter is
// indistinguishable from the white card once the pulse drops to 45% opacity.
function CarouselSkeleton({ count = 4 }: CarouselSkeletonProps) {
  return (
    <div className="mt-3" data-testid="carousel-skeleton">
      <div className="mb-2.5 h-4 w-40 animate-pulse-subtle rounded bg-border-strong" />
      <div className="no-scrollbar -mx-1 flex gap-3 overflow-x-hidden px-1 py-1">
        {Array.from({ length: count }, (_, i) => (
          <div
            key={i}
            className="animate-pulse-subtle shrink-0 overflow-hidden rounded-card border border-border bg-surface"
            style={{ width: `${CARD_WIDTH_REM}rem` }}
          >
            <div className="aspect-square bg-border" />
            <div className="flex flex-col gap-2 p-3">
              <div className="h-3 w-2/5 rounded bg-border-strong" />
              <div className="h-3.5 w-[85%] rounded bg-border-strong" />
              <div className="h-3 w-[70%] rounded bg-border-strong" />
              <div className="h-3 w-[55%] rounded bg-border-strong" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

interface ProductSectionProps {
  state: 'input-streaming' | 'input-available' | 'output-available' | 'output-error';
  output?: ToolOutput;
  errorText?: string;
}

export function ProductSection({ state, output, errorText }: ProductSectionProps) {
  if (state === 'input-streaming' || state === 'input-available') {
    return <CarouselSkeleton count={4} />;
  }

  if (state === 'output-error') {
    return (
      <p className="my-2 text-[0.8rem] italic text-faint">
        {errorText ?? 'Product search encountered an error.'}
      </p>
    );
  }

  if (!output || output.products.length === 0) {
    return null;
  }

  const header = buildSectionHeader(
    output.appliedFilters ?? {},
    output.products.length,
    output.totalAvailable,
  );

  return (
    <section className="animate-fade-in mt-3" data-testid="product-section">
      <div className="mb-2 flex flex-wrap items-baseline gap-x-1.5">
        <h4 className="m-0 text-sm font-semibold text-text" data-testid="section-title">
          {header.title}
        </h4>
        <span className="text-[0.78rem] text-faint">· {header.meta}</span>
      </div>

      {/* Render only the user-facing `userNote`, never any model-facing hint. */}
      {output.userNote && (
        <p className="mb-2 text-[0.8rem] italic text-muted">{output.userNote}</p>
      )}

      <ProductCarousel products={output.products} />
    </section>
  );
}
