import { useState } from 'react';
import { ProductGrid } from './ProductGrid';
import type { ToolOutput } from '../types';

const FIXTURE_OUTPUT: ToolOutput = {
  products: [
    {
      id: 4,
      title: 'Red Lipstick',
      description:
        'The Red Lipstick is a classic and bold choice for adding a pop of color to your lips. With a creamy and pigmented formula, it provides a vibrant and long-lasting finish.',
      price: 12.99,
      thumbnail:
        'https://cdn.dummyjson.com/product-images/beauty/red-lipstick/thumbnail.webp',
      rating: 4.36,
      discountPercentage: 19.03,
      category: 'beauty',
    },
    {
      id: 78,
      title: 'Apple MacBook Pro 14 Inch Space Grey',
      description:
        "The MacBook Pro 14 Inch in Space Grey is a powerful and sleek laptop, featuring Apple's M1 Pro chip for exceptional performance and a stunning Liquid Retina XDR display.",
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
        'The Apple AirPods Max in Silver are premium over-ear headphones with high-fidelity audio, active noise cancellation, and a luxurious design.',
      price: 549.99,
      thumbnail:
        'https://cdn.dummyjson.com/product-images/mobile-accessories/apple-airpods-max-silver/thumbnail.webp',
      rating: 3.47,
      discountPercentage: 13.78,
      category: 'mobile-accessories',
    },
  ],
  totalAvailable: 3,
  appliedFilters: {},
  hint: 'Showing featured products matching your search',
};

export function WidgetPreview() {
  const [showSkeleton, setShowSkeleton] = useState(false);

  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'var(--color-bg)',
        padding: '2rem',
        fontFamily: 'var(--font-sans)',
      }}
    >
      <div style={{ maxWidth: '900px', margin: '0 auto' }}>
        {/* Header */}
        <div style={{ marginBottom: '2rem' }}>
          <div
            style={{
              display: 'inline-block',
              background: '#fff3cd',
              color: '#856404',
              fontSize: '0.75rem',
              fontWeight: 600,
              padding: '3px 10px',
              borderRadius: '100px',
              border: '1px solid #ffd466',
              marginBottom: '0.75rem',
              letterSpacing: '0.06em',
              textTransform: 'uppercase',
            }}
          >
            DEV ONLY — Widget Preview
          </div>
          <h1
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: '1.75rem',
              fontWeight: 700,
              color: 'var(--color-text)',
              margin: '0 0 0.4rem',
              letterSpacing: '-0.02em',
            }}
          >
            ProductGrid Component Preview
          </h1>
          <p style={{ color: 'var(--color-text-muted)', fontSize: '0.9rem', margin: 0 }}>
            Preview product card widgets with fixture data. Toggle skeleton state below.
          </p>
        </div>

        {/* Controls */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.75rem',
            padding: '0.75rem 1rem',
            background: 'var(--color-surface)',
            border: '1px solid var(--color-border)',
            borderRadius: '10px',
            marginBottom: '1.5rem',
          }}
        >
          <span style={{ fontSize: '0.875rem', fontWeight: 500, color: 'var(--color-text-muted)' }}>
            State:
          </span>
          <button
            onClick={() => setShowSkeleton(false)}
            style={{
              padding: '0.35rem 0.75rem',
              borderRadius: '6px',
              border: '1px solid',
              borderColor: !showSkeleton ? 'var(--color-accent)' : 'var(--color-border)',
              background: !showSkeleton ? 'var(--color-accent-light)' : 'transparent',
              color: !showSkeleton ? 'var(--color-accent)' : 'var(--color-text-muted)',
              cursor: 'pointer',
              fontSize: '0.8rem',
              fontWeight: 500,
              transition: 'all 0.12s',
            }}
          >
            output-available
          </button>
          <button
            onClick={() => setShowSkeleton(true)}
            style={{
              padding: '0.35rem 0.75rem',
              borderRadius: '6px',
              border: '1px solid',
              borderColor: showSkeleton ? 'var(--color-accent)' : 'var(--color-border)',
              background: showSkeleton ? 'var(--color-accent-light)' : 'transparent',
              color: showSkeleton ? 'var(--color-accent)' : 'var(--color-text-muted)',
              cursor: 'pointer',
              fontSize: '0.8rem',
              fontWeight: 500,
              transition: 'all 0.12s',
            }}
          >
            input-streaming (skeleton)
          </button>
        </div>

        {/* Section: tool-searchProducts */}
        <section style={{ marginBottom: '2.5rem' }}>
          <div style={{ marginBottom: '0.75rem' }}>
            <code
              style={{
                fontSize: '0.8rem',
                background: 'var(--color-surface-subtle)',
                border: '1px solid var(--color-border)',
                padding: '2px 8px',
                borderRadius: '4px',
                color: 'var(--color-accent)',
              }}
            >
              tool-searchProducts
            </code>
          </div>

          <div
            style={{
              background: 'var(--color-surface)',
              border: '1px solid var(--color-border)',
              borderRadius: '12px',
              padding: '1.25rem',
            }}
          >
            {/* Simulated assistant message */}
            <div style={{ display: 'flex', gap: '0.65rem' }}>
              <div
                style={{
                  width: '26px',
                  height: '26px',
                  borderRadius: '50%',
                  background: 'var(--color-accent)',
                  flexShrink: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginTop: '2px',
                }}
              >
                <span style={{ fontSize: '11px', color: '#fff', fontWeight: 700 }}>S</span>
              </div>
              <div style={{ flex: 1 }}>
                <p className="prose-chat" style={{ margin: '0 0 0.25rem', fontSize: '0.9375rem', lineHeight: 1.7, color: 'var(--color-text)' }}>
                  Here are some great options I found for you:
                </p>
                <ProductGrid
                  state={showSkeleton ? 'input-streaming' : 'output-available'}
                  output={!showSkeleton ? FIXTURE_OUTPUT : undefined}
                />
              </div>
            </div>
          </div>
        </section>

        {/* Section: error state */}
        <section style={{ marginBottom: '2.5rem' }}>
          <div style={{ marginBottom: '0.75rem' }}>
            <code
              style={{
                fontSize: '0.8rem',
                background: 'var(--color-surface-subtle)',
                border: '1px solid var(--color-border)',
                padding: '2px 8px',
                borderRadius: '4px',
                color: '#c0392b',
              }}
            >
              output-error
            </code>
          </div>
          <div
            style={{
              background: 'var(--color-surface)',
              border: '1px solid var(--color-border)',
              borderRadius: '12px',
              padding: '1.25rem',
            }}
          >
            <div style={{ display: 'flex', gap: '0.65rem' }}>
              <div
                style={{
                  width: '26px',
                  height: '26px',
                  borderRadius: '50%',
                  background: 'var(--color-accent)',
                  flexShrink: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <span style={{ fontSize: '11px', color: '#fff', fontWeight: 700 }}>S</span>
              </div>
              <div style={{ flex: 1 }}>
                <ProductGrid
                  state="output-error"
                  errorText="Failed to reach product search API."
                />
              </div>
            </div>
          </div>
        </section>

        {/* Back link */}
        <a
          href="/"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.3rem',
            fontSize: '0.875rem',
            color: 'var(--color-accent)',
            textDecoration: 'none',
          }}
        >
          ← Back to app
        </a>
      </div>
    </div>
  );
}
