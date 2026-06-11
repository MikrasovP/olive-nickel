import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { ProductCard } from './ProductCard';
import type { ProductSummary } from '../types';

interface ProductCarouselProps {
  products: ProductSummary[];
}

// Card width shared with the loading skeleton (ProductSection) so the shimmer
// blocks match the real cards exactly.
export const CARD_WIDTH_REM = 13;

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

  // measure() runs from mount, scroll, and a ResizeObserver that refires every
  // streamed token. Mirror state in refs and dispatch only changed values so
  // steady-state fires are no-ops — required to avoid the streaming update storm.
  const overflowingRef = useRef(false);
  const canLeftRef = useRef(false);
  const canRightRef = useRef(false);

  const measure = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    const over = maxScroll > 1;
    // paddingLeft is part of the threshold: the scroller settles at
    // scrollLeft = paddingLeft (not 0) at the leftmost snap point.
    const paddingLeft = parseFloat(getComputedStyle(el).paddingLeft) || 0;
    const leftThreshold = paddingLeft + 1; // +1 for sub-pixel jitter
    const nextLeft = el.scrollLeft > leftThreshold;
    const nextRight = el.scrollLeft < maxScroll - 1;

    if (over !== overflowingRef.current) {
      overflowingRef.current = over;
      setOverflowing(over);
    }
    if (nextLeft !== canLeftRef.current) {
      canLeftRef.current = nextLeft;
      setCanLeft(nextLeft);
    }
    if (nextRight !== canRightRef.current) {
      canRightRef.current = nextRight;
      setCanRight(nextRight);
    }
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
      // An explicit conditional opacity class is used because disabled:opacity-0
      // can lose the Tailwind v4 cascade race against group-hover:opacity-100.
      className={[
        'absolute top-1/2 z-10 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full',
        'border border-border bg-surface/95 text-muted shadow-md backdrop-blur',
        'transition-opacity duration-150',
        // Only render on hover-capable pointers; reveal on carousel hover.
        '[@media(hover:hover)]:flex',
        // When not disabled: invisible until the carousel is hovered.
        // When disabled: always invisible (explicit class beats group-hover).
        disabled ? 'opacity-0 pointer-events-none' : 'opacity-0 group-hover/carousel:opacity-100 hover:text-accent cursor-pointer',
        side === 'left' ? 'left-1' : 'right-1',
      ].join(' ')}
    >
      <Icon size={18} />
    </button>
  );
}
