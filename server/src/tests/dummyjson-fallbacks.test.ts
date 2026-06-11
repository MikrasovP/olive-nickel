/** Zero-result keyword retry, price-filter fallbacks (hint/userNote), and catalog-unreachable. */

import { describe, it, expect, vi, afterEach } from 'vitest';
import { makeProduct, makeProductListResponse, makeFetchMock } from './fixtures/products.js';

describe('searchProducts: zero-result fallback logic', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('retries with last keyword when initial query returns empty', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => makeProductListResponse([]) })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => makeProductListResponse([makeProduct({ id: 99, title: 'Cool Gadget' })]),
      });
    vi.stubGlobal('fetch', fetchMock);

    const { searchProducts } = await import('../lib/dummyjson-client.js');
    const result = await searchProducts({ query: 'cheap cool gadget' });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][0] as string).toContain('q=gadget'); // fallback uses last keyword
    expect(result.products).toHaveLength(1);
    expect(result.products[0].id).toBe(99);
    expect(result.hint).toBeUndefined(); // found products, so no hint
  });

  it('returns hint when both initial and fallback return empty', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => makeProductListResponse([]) });
    vi.stubGlobal('fetch', fetchMock);

    const { searchProducts } = await import('../lib/dummyjson-client.js');
    const result = await searchProducts({ query: 'cheap cool gadget' });

    expect(result.products).toHaveLength(0);
    expect(result.totalAvailable).toBe(0);
    expect(result.hint).toBeDefined();
    expect(result.hint).toContain('No products found');
  });

  it('returns empty + hint immediately when single-word query returns nothing', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => makeProductListResponse([]) });
    vi.stubGlobal('fetch', fetchMock);

    const { searchProducts } = await import('../lib/dummyjson-client.js');
    // Single-word query: no separate fallback (fallbackKeyword === query).
    const result = await searchProducts({ query: 'xyznotfound' });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.hint).toBeDefined();
  });
});

describe('searchProducts: price-filter fallback (no products match constraint)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('maxPrice fallback: returns 5 cheapest when all products exceed maxPrice', async () => {
    const products = [1099, 1299, 1499, 1599, 1799, 1999].map((price, i) => makeProduct({ id: i + 1, price }));
    vi.stubGlobal('fetch', makeFetchMock(makeProductListResponse(products)));

    const { searchProducts } = await import('../lib/dummyjson-client.js');
    const result = await searchProducts({ query: 'laptop', maxPrice: 500 });

    expect(result.products).toHaveLength(5);
    expect(result.products[0].price).toBe(1099);
    expect(result.products[4].price).toBe(1799);
    expect(result.hint).toContain('cheapest available');
    expect(result.userNote).toContain('under $500');
    expect(result.userNote).toContain('1099');
    expect(result.userNote).not.toMatch(/\btell\b/i);
    expect(result.appliedFilters.maxPrice).toBe(500);
  });

  it('minPrice fallback: returns 5 most expensive when all products are below minPrice', async () => {
    const products = [10, 20, 30, 40, 50, 60].map((price, i) => makeProduct({ id: i + 1, price }));
    vi.stubGlobal('fetch', makeFetchMock(makeProductListResponse(products)));

    const { searchProducts } = await import('../lib/dummyjson-client.js');
    const result = await searchProducts({ query: 'watch', minPrice: 100 });

    expect(result.products).toHaveLength(5);
    expect(result.products[0].price).toBe(60);
    expect(result.products[4].price).toBe(20);
    expect(result.hint).toContain('most expensive available');
    expect(result.userNote).toContain('over $100');
    expect(result.userNote).toContain('60');
    expect(result.userNote).not.toMatch(/\btell\b/i);
    expect(result.appliedFilters.minPrice).toBe(100);
  });

  it('both-bounds fallback: returns 5 cheapest ascending and hint names both bounds', async () => {
    const products = [500, 600, 700, 800, 900, 1000].map((price, i) => makeProduct({ id: i + 1, price }));
    vi.stubGlobal('fetch', makeFetchMock(makeProductListResponse(products)));

    const { searchProducts } = await import('../lib/dummyjson-client.js');
    const result = await searchProducts({ query: 'laptop', minPrice: 50, maxPrice: 200 });

    expect(result.products).toHaveLength(5);
    expect(result.products[0].price).toBe(500);
    expect(result.products[4].price).toBe(900);
    expect(result.hint).toContain('50');
    expect(result.hint).toContain('200');
    expect(result.userNote).toContain('$50');
    expect(result.userNote).toContain('$200');
    expect(result.userNote).toContain('500'); // actual floor
    expect(result.userNote).not.toMatch(/\btell\b/i);
    expect(result.appliedFilters.minPrice).toBe(50);
    expect(result.appliedFilters.maxPrice).toBe(200);
    expect(result.totalAvailable).toBe(5);
  });

  it('genuinely-empty path (no products at all) keeps original behavior + user-toned note', async () => {
    vi.stubGlobal('fetch', makeFetchMock(makeProductListResponse([])));

    const { searchProducts } = await import('../lib/dummyjson-client.js');
    const result = await searchProducts({ query: 'xyznotfound', maxPrice: 100 });

    expect(result.products).toHaveLength(0);
    expect(result.totalAvailable).toBe(0);
    expect(result.hint).toContain('No products found');
    expect(result.userNote).toBe('No matches for this search.');
  });
});

describe('browseCategory: price-filter fallback (no products match constraint)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('maxPrice fallback: returns 5 cheapest when all products exceed maxPrice', async () => {
    const products = [1099, 1299, 1499, 1599, 1799, 1999].map((price, i) =>
      makeProduct({ id: i + 1, price, category: 'laptops' }),
    );
    vi.stubGlobal('fetch', makeFetchMock(makeProductListResponse(products)));

    const { browseCategory } = await import('../lib/dummyjson-client.js');
    const result = await browseCategory({ category: 'laptops', maxPrice: 500 });

    expect(result.products).toHaveLength(5);
    expect(result.products[0].price).toBe(1099);
    expect(result.products[4].price).toBe(1799);
    expect(result.hint).toContain('cheapest available');
    expect(result.userNote).toContain('under $500');
    expect(result.userNote).toContain('1099');
    expect(result.userNote).not.toMatch(/\btell\b/i);
    expect(result.appliedFilters.maxPrice).toBe(500);
    expect(result.totalAvailable).toBe(5);
  });

  it('minPrice fallback: returns 5 most expensive when all products are below minPrice', async () => {
    const products = [5, 10, 15, 20, 25, 30].map((price, i) =>
      makeProduct({ id: i + 1, price, category: 'beauty' }),
    );
    vi.stubGlobal('fetch', makeFetchMock(makeProductListResponse(products)));

    const { browseCategory } = await import('../lib/dummyjson-client.js');
    const result = await browseCategory({ category: 'beauty', minPrice: 100 });

    expect(result.products).toHaveLength(5);
    expect(result.products[0].price).toBe(30);
    expect(result.products[4].price).toBe(10);
    expect(result.hint).toContain('most expensive available');
    expect(result.userNote).toContain('over $100');
    expect(result.userNote).toContain('30');
    expect(result.userNote).not.toMatch(/\btell\b/i);
    expect(result.appliedFilters.minPrice).toBe(100);
  });

  it('both-bounds fallback: returns 5 cheapest ascending and hint names both bounds', async () => {
    const products = [800, 900, 1000, 1100, 1200, 1300].map((price, i) =>
      makeProduct({ id: i + 1, price, category: 'laptops' }),
    );
    vi.stubGlobal('fetch', makeFetchMock(makeProductListResponse(products)));

    const { browseCategory } = await import('../lib/dummyjson-client.js');
    const result = await browseCategory({ category: 'laptops', minPrice: 100, maxPrice: 500 });

    expect(result.products).toHaveLength(5);
    expect(result.products[0].price).toBe(800);
    expect(result.products[4].price).toBe(1200);
    expect(result.hint).toContain('100');
    expect(result.hint).toContain('500');
    expect(result.userNote).toContain('$100');
    expect(result.userNote).toContain('$500');
    expect(result.userNote).toContain('800'); // actual floor
    expect(result.userNote).not.toMatch(/\btell\b/i);
    expect(result.appliedFilters.minPrice).toBe(100);
    expect(result.appliedFilters.maxPrice).toBe(500);
    expect(result.totalAvailable).toBe(5);
  });

  it('genuinely-empty path (category has no products) keeps original behavior', async () => {
    vi.stubGlobal('fetch', makeFetchMock(makeProductListResponse([])));

    const { browseCategory } = await import('../lib/dummyjson-client.js');
    const result = await browseCategory({ category: 'laptops', maxPrice: 100 });

    expect(result.products).toHaveLength(0);
    expect(result.totalAvailable).toBe(0);
    expect(result.hint).toBeUndefined();
    expect(result.userNote).toBeUndefined();
  });

  it('catalog-unreachable failure carries NO userNote (model apology covers it)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ECONNRESET')));

    const { browseCategory } = await import('../lib/dummyjson-client.js');
    const result = await browseCategory({ category: 'laptops' });

    expect(result.products).toHaveLength(0);
    expect(result.hint).toContain('unreachable');
    expect(result.userNote).toBeUndefined();
  }, 10_000);
});

describe('DummyJSON client: retry on fetch failure', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns structured failure when fetch rejects twice', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error('ECONNRESET: connection reset'));
    vi.stubGlobal('fetch', fetchMock);

    const { searchProducts } = await import('../lib/dummyjson-client.js');
    const result = await searchProducts({ query: 'laptop' });

    expect(result.products).toEqual([]);
    expect(result.totalAvailable).toBe(0);
    expect(result.hint).toContain('unreachable');
  }, 10_000);

  it('returns normal result when fetch fails once then succeeds', async () => {
    const product = makeProduct({ id: 7, title: 'Good Laptop' });
    let callCount = 0;
    const fetchMock = vi.fn().mockImplementation(() => {
      callCount++;
      if (callCount === 1) return Promise.reject(new Error('ECONNRESET: temporary failure'));
      return Promise.resolve({ ok: true, json: async () => makeProductListResponse([product]) });
    });
    vi.stubGlobal('fetch', fetchMock);

    const { searchProducts } = await import('../lib/dummyjson-client.js');
    const result = await searchProducts({ query: 'laptop' });

    expect(result.products).toHaveLength(1);
    expect(result.products[0].id).toBe(7);
    expect(result.hint).toBeUndefined();
  }, 10_000);
});

describe('classifyErrorMessage: maps raw strings to user-readable messages', () => {
  it('classifies 429 rate limit errors', async () => {
    const { classifyErrorMessage } = await import('../lib/error-messages.js');
    expect(classifyErrorMessage('Error 429: Too Many Requests')).toContain('usage limit');
    expect(classifyErrorMessage('rate limit exceeded')).toContain('usage limit');
    expect(classifyErrorMessage('insufficient_quota')).toContain('usage limit');
    expect(classifyErrorMessage('You exceeded your quota')).toContain('usage limit');
  });

  it('classifies 401 auth errors', async () => {
    const { classifyErrorMessage } = await import('../lib/error-messages.js');
    expect(classifyErrorMessage('Error 401: Unauthorized')).toContain('credentials');
    expect(classifyErrorMessage('invalid api_key provided')).toContain('credentials');
    expect(classifyErrorMessage('Incorrect API key')).toContain('credentials');
  });

  it('classifies connectivity errors', async () => {
    const { classifyErrorMessage } = await import('../lib/error-messages.js');
    expect(classifyErrorMessage('ECONNRESET: connection reset by peer')).toContain('reach the AI service');
    expect(classifyErrorMessage('ENOTFOUND api.openai.com')).toContain('reach the AI service');
    expect(classifyErrorMessage('ETIMEDOUT')).toContain('reach the AI service');
    expect(classifyErrorMessage('ECONNREFUSED 127.0.0.1:11434')).toContain('reach the AI service');
    expect(classifyErrorMessage('fetch failed')).toContain('reach the AI service');
    expect(classifyErrorMessage('Cannot connect to server')).toContain('reach the AI service');
  });

  it('returns fallback for unknown errors', async () => {
    const { classifyErrorMessage } = await import('../lib/error-messages.js');
    expect(classifyErrorMessage('some unexpected error happened')).toContain('went wrong');
    expect(classifyErrorMessage('')).toContain('went wrong');
  });
});
