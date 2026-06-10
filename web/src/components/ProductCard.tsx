import { useState } from 'react';
import { Star } from 'lucide-react';
import type { ProductSummary } from '../types';

interface Props {
  product: ProductSummary;
}

/** Compact single-glyph rating ("★ 4.6") so it never forces the price to clip. */
function CompactRating({ rating }: { rating: number }) {
  return (
    <span
      className="inline-flex shrink-0 items-center gap-0.5 text-faint"
      aria-label={`Rating: ${rating.toFixed(1)} out of 5`}
    >
      <Star size={12} className="fill-star text-star" strokeWidth={0} />
      <span className="text-[0.78rem] tabular-nums text-muted">{rating.toFixed(1)}</span>
    </span>
  );
}

export function ProductCard({ product }: Props) {
  const [imgError, setImgError] = useState(false);
  const showDiscount = product.discountPercentage > 5;

  return (
    <article
      className="product-card group/card flex flex-col overflow-hidden rounded-card border border-border bg-surface
                 transition-[transform,box-shadow,border-color] duration-150 ease-out
                 hover:-translate-y-0.5 hover:border-accent hover:shadow-[0_8px_24px_rgba(0,0,0,0.08)]"
    >
      {/* Image */}
      <div className="relative aspect-square shrink-0 overflow-hidden bg-surface-subtle">
        {!imgError ? (
          <img
            src={product.thumbnail}
            alt={product.title}
            onError={() => setImgError(true)}
            className="block h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-surface-subtle">
            <span className="text-3xl opacity-25">◻</span>
          </div>
        )}
        {showDiscount && (
          <div className="absolute left-2 top-2 rounded bg-accent px-1.5 py-0.5 text-[0.7rem] font-bold tracking-wide text-white">
            -{Math.round(product.discountPercentage)}%
          </div>
        )}
      </div>

      {/* Content */}
      <div className="flex flex-1 flex-col gap-1.5 p-3">
        {/* Category chip */}
        <span className="self-start rounded-full border border-border bg-surface-subtle px-2 py-px text-[0.68rem] font-medium capitalize tracking-wide text-faint">
          {product.category}
        </span>

        {/* Title */}
        <h3
          className="m-0 line-clamp-1 text-sm font-semibold leading-snug text-text"
          title={product.title}
        >
          {product.title}
        </h3>

        {/* Description */}
        <p className="m-0 line-clamp-2 flex-1 text-[0.8rem] leading-normal text-muted">
          {product.description}
        </p>

        {/* Footer: price + rating. min-w-0 + shrink rules keep the price visible. */}
        <div className="mt-1 flex items-center justify-between gap-2">
          <span className="shrink-0 text-base font-bold tabular-nums text-text">
            ${product.price.toFixed(2)}
          </span>
          <CompactRating rating={product.rating} />
        </div>
      </div>
    </article>
  );
}
