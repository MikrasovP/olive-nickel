import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { ProductCard } from './ProductCard';
import type { ProductSummary } from '../types';

interface ProductCarouselProps {
  products: ProductSummary[];
}

const CARD_WIDTH_REM = 13;

/**
 * Horizontal, snap-based product carousel — no library.
 * - Pure CSS scroll-snap (snap-x mandatory, cards snap-start).
 * - Scrollbar hidden but scrollable (.no-scrollbar); native swipe/trackpad works.
 * - On hover-capable devices, left/right arrows appear on container hover and
 *   disable at the track ends. Arrows are hidden entirely when nothing overflows.
 */
export function ProductCarousel({ products }: ProductCarouselProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(false);
  const [overflowing, setOverflowing] = useState(false);
  const rafRef = useRef<number | null>(null);

  const measure = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    const over = maxScroll > 1;
    setOverflowing(over);
    setCanLeft(el.scrollLeft > 1);
    setCanRight(el.scrollLeft < maxScroll - 1);
  }, []);

  const onScroll = useCallback(() => {
    if (rafRef.current != null) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      measure();
    });
  }, [measure]);

  useEffect(() => {
    measure();
    const el = scrollerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(el);
    return () => {
      ro.disconnect();
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
    };
  }, [measure, products.length]);

  const scrollByCards = useCallback((dir: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    // Advance by ~85% of the visible width for a comfortable paging feel.
    el.scrollBy({ left: dir * el.clientWidth * 0.85, behavior: 'smooth' });
  }, []);

  return (
    <div className="group/carousel relative -mx-1">
      <div
        ref={scrollerRef}
        onScroll={onScroll}
        className="no-scrollbar flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-smooth px-1 py-1"
      >
        {products.map((product) => (
          <div
            key={product.id}
            className="shrink-0 snap-start"
            style={{ width: `${CARD_WIDTH_REM}rem` }}
          >
            <ProductCard product={product} />
          </div>
        ))}
      </div>

      {/* Hover arrows — only on hover-capable devices, only when overflowing. */}
      {overflowing && (
        <>
          <CarouselArrow
            side="left"
            disabled={!canLeft}
            onClick={() => scrollByCards(-1)}
          />
          <CarouselArrow
            side="right"
            disabled={!canRight}
            onClick={() => scrollByCards(1)}
          />
        </>
      )}
    </div>
  );
}

interface CarouselArrowProps {
  side: 'left' | 'right';
  disabled: boolean;
  onClick: () => void;
}

function CarouselArrow({ side, disabled, onClick }: CarouselArrowProps) {
  const Icon = side === 'left' ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      aria-label={side === 'left' ? 'Scroll left' : 'Scroll right'}
      onClick={onClick}
      disabled={disabled}
      className={[
        'absolute top-1/2 z-10 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full',
        'border border-border bg-surface/95 text-muted shadow-md backdrop-blur',
        'transition-opacity duration-150',
        // Only render on hover-capable pointers; reveal on carousel hover.
        '[@media(hover:hover)]:flex',
        'opacity-0 group-hover/carousel:opacity-100',
        'hover:text-accent disabled:cursor-default disabled:opacity-0',
        side === 'left' ? 'left-1' : 'right-1',
      ].join(' ')}
    >
      <Icon size={18} />
    </button>
  );
}
