import type { AppliedFilters } from '../types';

/** "mobile-accessories" -> "Mobile Accessories", "lipstick" -> "Lipstick" */
export function titleCase(slug: string): string {
  return slug
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function formatPriceBound(value: number): string {
  // Drop trailing ".00" for clean labels: 500 -> "$500", 19.99 -> "$19.99"
  return Number.isInteger(value) ? `$${value}` : `$${value.toFixed(2)}`;
}

/** "· price ↑" / "· rating ↓" / "· title" */
function sortLabel(filters: AppliedFilters): string | null {
  if (!filters.sortBy) return null;
  const arrow = filters.order === 'desc' ? '↓' : filters.order === 'asc' ? '↑' : '';
  return arrow ? `${filters.sortBy} ${arrow}` : filters.sortBy;
}

/** "· under $500" / "· over $100" / "· $100–$300" */
function priceLabel(filters: AppliedFilters): string | null {
  const hasMin = typeof filters.minPrice === 'number';
  const hasMax = typeof filters.maxPrice === 'number';
  if (hasMin && hasMax) {
    return `${formatPriceBound(filters.minPrice!)}–${formatPriceBound(filters.maxPrice!)}`;
  }
  if (hasMax) return `under ${formatPriceBound(filters.maxPrice!)}`;
  if (hasMin) return `over ${formatPriceBound(filters.minPrice!)}`;
  return null;
}

/** "8 items" when all shown, "showing 10 of 42" when more exist. */
function countLabel(shown: number, total: number): string {
  if (total > shown) return `showing ${shown} of ${total}`;
  return `${total} ${total === 1 ? 'item' : 'items'}`;
}

export interface SectionHeader {
  /** Primary title, e.g. "Laptops" or `Results for "lipstick"`. */
  title: string;
  /** Dot-joined meta segments after the title (sort, price, count). */
  meta: string;
}

/**
 * Derive the carousel section header from the tool's appliedFilters and counts.
 * The title leads; meta segments are joined with " · ".
 */
export function buildSectionHeader(
  filters: AppliedFilters,
  shown: number,
  total: number,
): SectionHeader {
  let title: string;
  if (filters.category) {
    title = titleCase(filters.category);
  } else if (filters.query) {
    title = `Results for "${filters.query}"`;
  } else {
    title = 'Products';
  }

  const segments: string[] = [];
  const sort = sortLabel(filters);
  if (sort) segments.push(sort);
  const price = priceLabel(filters);
  if (price) segments.push(price);
  segments.push(countLabel(shown, total));

  return { title, meta: segments.join(' · ') };
}
