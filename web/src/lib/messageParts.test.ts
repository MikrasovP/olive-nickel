import { describe, expect, it } from 'vitest';
import {
  hasCuratedShowProducts,
  isRetrievalToolPart,
  isShowProductsPart,
} from './messageParts';

const PRODUCT = {
  id: 1,
  title: 'Apple MacBook Pro',
  description: 'Powerful laptop',
  price: 1299.99,
  thumbnail: 'https://example.com/1.png',
  rating: 4.8,
  discountPercentage: 5,
  category: 'laptops',
};

describe('isRetrievalToolPart', () => {
  it('matches the two retrieval tool types', () => {
    expect(isRetrievalToolPart({ type: 'tool-searchProducts' })).toBe(true);
    expect(isRetrievalToolPart({ type: 'tool-browseCategory' })).toBe(true);
  });

  it('rejects non-retrieval part types', () => {
    expect(isRetrievalToolPart({ type: 'tool-showProducts' })).toBe(false);
    expect(isRetrievalToolPart({ type: 'tool-suggestFollowUps' })).toBe(false);
    expect(isRetrievalToolPart({ type: 'text' })).toBe(false);
  });
});

describe('isShowProductsPart', () => {
  it('matches only the showProducts tool type', () => {
    expect(isShowProductsPart({ type: 'tool-showProducts' })).toBe(true);
    expect(isShowProductsPart({ type: 'tool-searchProducts' })).toBe(false);
    expect(isShowProductsPart({ type: 'text' })).toBe(false);
  });
});

describe('hasCuratedShowProducts', () => {
  it('is true when an output-available showProducts part has ≥1 product', () => {
    const parts = [
      { type: 'text' },
      {
        type: 'tool-showProducts',
        state: 'output-available',
        output: { title: 'Top Picks', products: [PRODUCT] },
      },
    ];
    expect(hasCuratedShowProducts(parts)).toBe(true);
  });

  it('is false when the showProducts part is not output-available', () => {
    const parts = [
      {
        type: 'tool-showProducts',
        state: 'input-streaming',
        output: undefined,
      },
    ];
    expect(hasCuratedShowProducts(parts)).toBe(false);
  });

  it('is false when the curated product list is empty', () => {
    const parts = [
      {
        type: 'tool-showProducts',
        state: 'output-available',
        output: { title: 'Empty', products: [] },
      },
    ];
    expect(hasCuratedShowProducts(parts)).toBe(false);
  });

  it('is false when output is missing or malformed', () => {
    const noOutput = { type: 'tool-showProducts', state: 'output-available' };
    const noProducts = {
      type: 'tool-showProducts',
      state: 'output-available',
      output: { title: 'x' },
    };
    expect(hasCuratedShowProducts([noOutput])).toBe(false);
    expect(hasCuratedShowProducts([noProducts])).toBe(false);
  });

  it('is false for a retrieval-only message (fallback path)', () => {
    const parts = [
      {
        type: 'tool-browseCategory',
        state: 'output-available',
        output: { products: [PRODUCT], totalAvailable: 1, appliedFilters: {} },
      },
      { type: 'text' },
    ];
    expect(hasCuratedShowProducts(parts)).toBe(false);
  });
});
