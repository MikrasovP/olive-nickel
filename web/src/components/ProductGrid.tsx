import { ProductCard } from './ProductCard';
import type { ProductSummary, ToolOutput } from '../types';

interface ProductSkeletonProps {
  count?: number;
}

function ProductSkeleton({ count = 3 }: ProductSkeletonProps) {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))',
        gap: '0.75rem',
        marginTop: '0.75rem',
      }}
    >
      {Array.from({ length: count }, (_, i) => (
        <div
          key={i}
          className="animate-pulse-subtle"
          style={{
            background: 'var(--color-surface)',
            border: '1px solid var(--color-border)',
            borderRadius: '12px',
            overflow: 'hidden',
          }}
        >
          <div style={{ aspectRatio: '1/1', background: 'var(--color-surface-subtle)' }} />
          <div style={{ padding: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <div style={{ height: '12px', width: '40%', background: 'var(--color-border)', borderRadius: '6px' }} />
            <div style={{ height: '14px', width: '85%', background: 'var(--color-border)', borderRadius: '6px' }} />
            <div style={{ height: '12px', width: '70%', background: 'var(--color-border)', borderRadius: '6px' }} />
            <div style={{ height: '12px', width: '55%', background: 'var(--color-border)', borderRadius: '6px' }} />
          </div>
        </div>
      ))}
    </div>
  );
}

interface ProductGridProps {
  state: 'input-streaming' | 'input-available' | 'output-available' | 'output-error';
  output?: ToolOutput;
  errorText?: string;
  toolName?: string;
}

export function ProductGrid({ state, output, errorText }: ProductGridProps) {
  if (state === 'input-streaming' || state === 'input-available') {
    return <ProductSkeleton count={3} />;
  }

  if (state === 'output-error') {
    return (
      <p
        style={{
          margin: '0.5rem 0',
          fontSize: '0.8rem',
          color: 'var(--color-text-faint)',
          fontStyle: 'italic',
        }}
      >
        {errorText ?? 'Product search encountered an error.'}
      </p>
    );
  }

  // output-available
  if (!output || output.products.length === 0) {
    return null;
  }

  return (
    <div className="animate-fade-in" style={{ marginTop: '0.75rem' }}>
      {output.hint && (
        <p
          style={{
            fontSize: '0.8rem',
            color: 'var(--color-text-muted)',
            margin: '0 0 0.5rem',
            fontStyle: 'italic',
          }}
        >
          {output.hint}
        </p>
      )}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))',
          gap: '0.75rem',
        }}
      >
        {output.products.map((product: ProductSummary) => (
          <ProductCard key={product.id} product={product} />
        ))}
      </div>
      {output.totalAvailable > output.products.length && (
        <p
          style={{
            fontSize: '0.78rem',
            color: 'var(--color-text-faint)',
            margin: '0.5rem 0 0',
            textAlign: 'right',
          }}
        >
          Showing {output.products.length} of {output.totalAvailable} results
        </p>
      )}
    </div>
  );
}
