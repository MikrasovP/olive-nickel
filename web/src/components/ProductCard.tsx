import { useState } from 'react';
import type { ProductSummary } from '../types';

interface Props {
  product: ProductSummary;
}

function StarRating({ rating }: { rating: number }) {
  const full = Math.floor(rating);
  const partial = rating - full;
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`Rating: ${rating} stars`}>
      <span
        style={{ color: '#c8a84b', fontSize: '0.8rem', letterSpacing: '-0.5px' }}
      >
        {Array.from({ length: 5 }, (_, i) => {
          if (i < full) return '★';
          if (i === full && partial >= 0.4) return '★';
          return '☆';
        }).join('')}
      </span>
      <span style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)', fontVariantNumeric: 'tabular-nums' }}>
        {rating.toFixed(1)}
      </span>
    </span>
  );
}

export function ProductCard({ product }: Props) {
  const [imgError, setImgError] = useState(false);
  const showDiscount = product.discountPercentage > 5;

  return (
    <article
      className="product-card"
      style={{
        background: 'var(--color-surface)',
        border: '1px solid var(--color-border)',
        borderRadius: '12px',
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        transition: 'transform 0.15s ease, box-shadow 0.15s ease, border-color 0.15s ease',
        cursor: 'default',
      }}
      onMouseEnter={e => {
        const el = e.currentTarget;
        el.style.transform = 'translateY(-2px)';
        el.style.boxShadow = '0 8px 24px rgba(0,0,0,0.08)';
        el.style.borderColor = 'var(--color-accent)';
      }}
      onMouseLeave={e => {
        const el = e.currentTarget;
        el.style.transform = 'translateY(0)';
        el.style.boxShadow = 'none';
        el.style.borderColor = 'var(--color-border)';
      }}
    >
      {/* Image */}
      <div
        style={{
          aspectRatio: '1 / 1',
          background: 'var(--color-surface-subtle)',
          overflow: 'hidden',
          position: 'relative',
          flexShrink: 0,
        }}
      >
        {!imgError ? (
          <img
            src={product.thumbnail}
            alt={product.title}
            onError={() => setImgError(true)}
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              display: 'block',
            }}
          />
        ) : (
          <div
            style={{
              width: '100%',
              height: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'var(--color-surface-subtle)',
            }}
          >
            <span style={{ fontSize: '2rem', opacity: 0.25 }}>◻</span>
          </div>
        )}
        {showDiscount && (
          <div
            style={{
              position: 'absolute',
              top: '8px',
              left: '8px',
              background: 'var(--color-accent)',
              color: '#fff',
              fontSize: '0.7rem',
              fontWeight: 700,
              padding: '2px 6px',
              borderRadius: '4px',
              letterSpacing: '0.02em',
            }}
          >
            -{Math.round(product.discountPercentage)}%
          </div>
        )}
      </div>

      {/* Content */}
      <div style={{ padding: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.3rem', flex: 1 }}>
        {/* Category chip */}
        <span
          style={{
            display: 'inline-block',
            fontSize: '0.68rem',
            fontWeight: 500,
            color: 'var(--color-text-faint)',
            background: 'var(--color-surface-subtle)',
            border: '1px solid var(--color-border)',
            padding: '1px 7px',
            borderRadius: '100px',
            textTransform: 'capitalize',
            letterSpacing: '0.03em',
            alignSelf: 'flex-start',
          }}
        >
          {product.category}
        </span>

        {/* Title */}
        <h3
          style={{
            margin: 0,
            fontSize: '0.875rem',
            fontWeight: 600,
            color: 'var(--color-text)',
            lineHeight: 1.35,
            overflow: 'hidden',
            display: '-webkit-box',
            WebkitLineClamp: 1,
            WebkitBoxOrient: 'vertical',
          }}
          title={product.title}
        >
          {product.title}
        </h3>

        {/* Description */}
        <p
          style={{
            margin: 0,
            fontSize: '0.8rem',
            color: 'var(--color-text-muted)',
            lineHeight: 1.5,
            overflow: 'hidden',
            display: '-webkit-box',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical',
            flex: 1,
          }}
        >
          {product.description}
        </p>

        {/* Footer: price + rating */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '0.25rem' }}>
          <span
            style={{
              fontSize: '1rem',
              fontWeight: 700,
              color: 'var(--color-text)',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            ${product.price.toFixed(2)}
          </span>
          <StarRating rating={product.rating} />
        </div>
      </div>
    </article>
  );
}
