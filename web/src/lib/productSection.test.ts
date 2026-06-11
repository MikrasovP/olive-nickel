import { describe, expect, it } from 'vitest';
import { buildSectionHeader, titleCase } from './productSection';

describe('titleCase', () => {
  it('title-cases a hyphenated slug', () => {
    expect(titleCase('mobile-accessories')).toBe('Mobile Accessories');
  });

  it('title-cases a single word', () => {
    expect(titleCase('lipstick')).toBe('Lipstick');
  });

  it('splits on underscores and spaces, dropping empties', () => {
    expect(titleCase('home_decoration items')).toBe('Home Decoration Items');
    expect(titleCase('--a--b--')).toBe('A B');
  });
});

describe('buildSectionHeader', () => {
  it('uses a title-cased category as the title when present', () => {
    const { title } = buildSectionHeader({ category: 'laptops' }, 3, 3);
    expect(title).toBe('Laptops');
  });

  it('falls back to a quoted query title when no category', () => {
    const { title } = buildSectionHeader({ query: 'lipstick' }, 3, 3);
    expect(title).toBe('Results for "lipstick"');
  });

  it('falls back to "Products" with no category or query', () => {
    const { title } = buildSectionHeader({}, 2, 2);
    expect(title).toBe('Products');
  });

  it('shows a plain item count when all results are shown', () => {
    expect(buildSectionHeader({ category: 'laptops' }, 8, 8).meta).toBe('8 items');
    expect(buildSectionHeader({ category: 'laptops' }, 1, 1).meta).toBe('1 item');
  });

  it('shows "showing N of M" when more results exist', () => {
    expect(buildSectionHeader({ category: 'laptops' }, 10, 42).meta).toBe('showing 10 of 42');
  });

  it('appends a sort label with the correct arrow', () => {
    expect(buildSectionHeader({ category: 'laptops', sortBy: 'price', order: 'asc' }, 3, 3).meta)
      .toBe('price ↑ · 3 items');
    expect(buildSectionHeader({ category: 'laptops', sortBy: 'rating', order: 'desc' }, 3, 3).meta)
      .toBe('rating ↓ · 3 items');
  });

  it('omits the arrow when order is absent', () => {
    expect(buildSectionHeader({ category: 'laptops', sortBy: 'title' }, 3, 3).meta)
      .toBe('title · 3 items');
  });

  it('formats price bounds, dropping trailing .00', () => {
    expect(buildSectionHeader({ category: 'x', maxPrice: 500 }, 3, 3).meta).toBe('under $500 · 3 items');
    expect(buildSectionHeader({ category: 'x', minPrice: 100 }, 3, 3).meta).toBe('over $100 · 3 items');
    expect(buildSectionHeader({ category: 'x', minPrice: 100, maxPrice: 300 }, 3, 3).meta)
      .toBe('$100–$300 · 3 items');
    expect(buildSectionHeader({ category: 'x', maxPrice: 19.99 }, 3, 3).meta)
      .toBe('under $19.99 · 3 items');
  });

  it('orders meta segments as sort · price · count', () => {
    const { meta } = buildSectionHeader(
      { category: 'laptops', sortBy: 'price', order: 'asc', maxPrice: 2500 },
      10,
      42,
    );
    expect(meta).toBe('price ↑ · under $2500 · showing 10 of 42');
  });
});
