/**
 * Unit tests for the DummyJSON client and tool functions.
 * All tests mock global fetch — no real network calls.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ─── Fixtures ──────────────────────────────────────────────────────────────────

function makeProduct(overrides: Partial<{
  id: number;
  title: string;
  description: string;
  price: number;
  thumbnail: string;
  rating: number;
  discountPercentage: number;
  category: string;
}> = {}) {
  return {
    id: 1,
    title: 'Essence Mascara Lash Princess',
    description: 'The Essence Mascara Lash Princess is a popular mascara',
    price: 9.99,
    thumbnail: 'https://cdn.dummyjson.com/products/images/beauty/1.png',
    rating: 4.94,
    discountPercentage: 7.17,
    category: 'beauty',
    ...overrides,
  };
}

function makeProductListResponse(products: ReturnType<typeof makeProduct>[], total = products.length) {
  return {
    products,
    total,
    skip: 0,
    limit: 20,
  };
}

function makeFetchMock(responseBody: unknown, status = 200): ReturnType<typeof vi.fn> {
  return vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? 'OK' : 'Error',
    json: vi.fn().mockResolvedValue(responseBody),
  });
}

const SELECT_FIELDS = 'id,title,description,price,thumbnail,rating,discountPercentage,category';

// ─── DummyJSON client: URL construction ────────────────────────────────────────

describe('DummyJSON client: URL construction', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = makeFetchMock(makeProductListResponse([makeProduct()]));
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('builds correct search URL with query param and select fields', async () => {
    const { searchProducts } = await import('../lib/dummyjson-client.js');
    await searchProducts({ query: 'lipstick', limit: 5 });

    // fetch is called at most twice (initial + optional retry); first call is the real one
    const url = fetchMock.mock.calls[0][0] as string;
    expect(url).toContain('https://dummyjson.com/products/search');
    expect(url).toContain('q=lipstick');
    expect(url).toContain(`select=${SELECT_FIELDS}`);
    expect(url).toContain('limit=20'); // always over-fetches ≥20 for search
  });

  it('encodes query string characters in search URL', async () => {
    const { searchProducts } = await import('../lib/dummyjson-client.js');
    await searchProducts({ query: 'red & blue', limit: 5 });

    const url = fetchMock.mock.calls[0][0] as string;
    // encodeURIComponent encodes space as %20 and & as %26
    expect(url).toContain('q=red%20%26%20blue');
  });

  it('builds correct category URL with category path', async () => {
    const { browseCategory } = await import('../lib/dummyjson-client.js');
    await browseCategory({ category: 'smartphones' });

    expect(fetchMock).toHaveBeenCalledOnce();
    const url = fetchMock.mock.calls[0][0] as string;
    expect(url).toContain('https://dummyjson.com/products/category/smartphones');
    expect(url).toContain(`select=${SELECT_FIELDS}`);
  });

  it('appends sortBy and order params when provided', async () => {
    const { browseCategory } = await import('../lib/dummyjson-client.js');
    await browseCategory({ category: 'laptops', sortBy: 'price', order: 'asc' });

    const url = fetchMock.mock.calls[0][0] as string;
    expect(url).toContain('sortBy=price');
    expect(url).toContain('order=asc');
  });

  it('does NOT append sortBy/order when not provided', async () => {
    const { browseCategory } = await import('../lib/dummyjson-client.js');
    await browseCategory({ category: 'laptops' });

    const url = fetchMock.mock.calls[0][0] as string;
    expect(url).not.toContain('sortBy');
    expect(url).not.toContain('order');
  });

  it('over-fetches (limit=20) when price filters are present in browseCategory', async () => {
    const { browseCategory } = await import('../lib/dummyjson-client.js');
    await browseCategory({ category: 'smartphones', maxPrice: 500 });

    const url = fetchMock.mock.calls[0][0] as string;
    expect(url).toContain('limit=20');
  });

  it('uses cap limit (at least 20) when no price filters in browseCategory', async () => {
    const { browseCategory } = await import('../lib/dummyjson-client.js');
    await browseCategory({ category: 'smartphones', limit: 5 });

    const url = fetchMock.mock.calls[0][0] as string;
    // fetchLimit = Math.max(20, cap=5) = 20
    expect(url).toContain('limit=20');
  });
});

// ─── DummyJSON client: 5s timeout ──────────────────────────────────────────────

describe('DummyJSON client: timeout/abort', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('passes an AbortSignal to fetch', async () => {
    const fetchMock = makeFetchMock(makeProductListResponse([makeProduct()]));
    vi.stubGlobal('fetch', fetchMock);

    const { searchProducts } = await import('../lib/dummyjson-client.js');
    await searchProducts({ query: 'laptop' });

    const opts = fetchMock.mock.calls[0][1] as { signal?: AbortSignal };
    expect(opts?.signal).toBeInstanceOf(AbortSignal);
  });

  it('AbortSignal is NOT aborted on a fast response', async () => {
    const fetchMock = makeFetchMock(makeProductListResponse([makeProduct()]));
    vi.stubGlobal('fetch', fetchMock);

    const { searchProducts } = await import('../lib/dummyjson-client.js');
    await searchProducts({ query: 'laptop' });

    const signal = (fetchMock.mock.calls[0][1] as { signal?: AbortSignal })?.signal;
    expect(signal?.aborted).toBe(false);
  });

  it('returns structured failure when fetch hangs for > 5s (both attempts time out)', async () => {
    vi.useFakeTimers();

    let abortCalled = false;
    const hangingFetch = vi.fn().mockImplementation((_url: string, opts: { signal: AbortSignal }) => {
      return new Promise<never>((_resolve, reject) => {
        opts.signal.addEventListener('abort', () => {
          abortCalled = true;
          const err = new Error('The operation was aborted');
          err.name = 'AbortError';
          reject(err);
        });
      });
    });
    vi.stubGlobal('fetch', hangingFetch);

    const { searchProducts } = await import('../lib/dummyjson-client.js');
    const promise = searchProducts({ query: 'laptop' });

    // Advance past both the 5 s abort timeout and the 300 ms retry delay, then
    // past the second 5 s abort timeout. advanceTimersByTimeAsync flushes
    // microtasks between each tick so promise chains resolve correctly.
    await vi.advanceTimersByTimeAsync(15000);

    // The AbortError is caught by fetchJSONWithRetry; after both attempts fail
    // searchProducts returns the structured "unreachable" response.
    const result = await promise;
    expect(result.products).toEqual([]);
    expect(result.hint).toContain('unreachable');
    expect(abortCalled).toBe(true);

    vi.useRealTimers();
  });
});

// ─── DummyJSON client: Zod validation ─────────────────────────────────────────

describe('DummyJSON client: Zod schema rejects malformed responses', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('rejects response missing products array', async () => {
    vi.stubGlobal('fetch', makeFetchMock({ total: 0 }));
    const { searchProducts } = await import('../lib/dummyjson-client.js');
    await expect(searchProducts({ query: 'laptop' })).rejects.toThrow();
  });

  it('rejects response where products contains items missing required fields', async () => {
    const badProduct = { id: 1, title: 'Missing price' /* no price, no thumbnail, etc. */ };
    vi.stubGlobal('fetch', makeFetchMock({ products: [badProduct], total: 1 }));

    const { searchProducts } = await import('../lib/dummyjson-client.js');
    await expect(searchProducts({ query: 'laptop' })).rejects.toThrow();
  });

  it('rejects response where total is a string', async () => {
    vi.stubGlobal('fetch', makeFetchMock({
      products: [makeProduct()],
      total: 'not-a-number',
    }));

    const { searchProducts } = await import('../lib/dummyjson-client.js');
    await expect(searchProducts({ query: 'laptop' })).rejects.toThrow();
  });

  it('returns structured failure on HTTP error status (via retry path)', async () => {
    // Both attempts return HTTP 500, so fetchJSONWithRetry returns null and
    // searchProducts returns the structured "unreachable" failure instead of throwing.
    vi.stubGlobal('fetch', makeFetchMock({}, 500));
    const { searchProducts } = await import('../lib/dummyjson-client.js');
    const result = await searchProducts({ query: 'laptop' });
    expect(result.products).toEqual([]);
    expect(result.hint).toContain('unreachable');
  }, 10_000);
});

// ─── DummyJSON client: field mapping ──────────────────────────────────────────

describe('DummyJSON client: maps fields to ProductSummary correctly', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('maps all ProductSummary fields from API response', async () => {
    const product = makeProduct({
      id: 42,
      title: 'Test Laptop',
      description: 'A test laptop description',
      price: 799.99,
      thumbnail: 'https://example.com/img.jpg',
      rating: 4.5,
      discountPercentage: 10.5,
      category: 'laptops',
    });
    vi.stubGlobal('fetch', makeFetchMock(makeProductListResponse([product])));

    const { searchProducts } = await import('../lib/dummyjson-client.js');
    const result = await searchProducts({ query: 'laptop' });

    expect(result.products).toHaveLength(1);
    const p = result.products[0];
    expect(p.id).toBe(42);
    expect(p.title).toBe('Test Laptop');
    expect(p.description).toBe('A test laptop description');
    expect(p.price).toBe(799.99);
    expect(p.thumbnail).toBe('https://example.com/img.jpg');
    expect(p.rating).toBe(4.5);
    expect(p.discountPercentage).toBe(10.5);
    expect(p.category).toBe('laptops');
  });

  it('totalAvailable is set from products.length after filtering', async () => {
    const products = [
      makeProduct({ id: 1, price: 100 }),
      makeProduct({ id: 2, price: 200 }),
      makeProduct({ id: 3, price: 300 }),
    ];
    vi.stubGlobal('fetch', makeFetchMock(makeProductListResponse(products)));

    const { searchProducts } = await import('../lib/dummyjson-client.js');
    const result = await searchProducts({ query: 'item', maxPrice: 200 });

    // After local price filter: items at 100 and 200 pass
    expect(result.products).toHaveLength(2);
    expect(result.totalAvailable).toBe(2);
  });
});

// ─── searchProducts tool: core logic ──────────────────────────────────────────

describe('searchProducts: over-fetch + local price filtering', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('applies local maxPrice filter after fetching', async () => {
    const products = [
      makeProduct({ id: 1, price: 100 }),
      makeProduct({ id: 2, price: 500 }),
      makeProduct({ id: 3, price: 1000 }),
    ];
    vi.stubGlobal('fetch', makeFetchMock(makeProductListResponse(products)));

    const { searchProducts } = await import('../lib/dummyjson-client.js');
    const result = await searchProducts({ query: 'laptop', maxPrice: 500 });

    expect(result.products.every(p => p.price <= 500)).toBe(true);
    expect(result.products.map(p => p.id)).toContain(1);
    expect(result.products.map(p => p.id)).toContain(2);
    expect(result.products.map(p => p.id)).not.toContain(3);
  });

  it('applies local minPrice filter after fetching', async () => {
    const products = [
      makeProduct({ id: 1, price: 50 }),
      makeProduct({ id: 2, price: 200 }),
      makeProduct({ id: 3, price: 400 }),
    ];
    vi.stubGlobal('fetch', makeFetchMock(makeProductListResponse(products)));

    const { searchProducts } = await import('../lib/dummyjson-client.js');
    const result = await searchProducts({ query: 'watch', minPrice: 100 });

    expect(result.products.every(p => p.price >= 100)).toBe(true);
    expect(result.products.map(p => p.id)).not.toContain(1);
  });

  it('applies both minPrice and maxPrice together', async () => {
    const products = [
      makeProduct({ id: 1, price: 50 }),
      makeProduct({ id: 2, price: 200 }),
      makeProduct({ id: 3, price: 400 }),
    ];
    vi.stubGlobal('fetch', makeFetchMock(makeProductListResponse(products)));

    const { searchProducts } = await import('../lib/dummyjson-client.js');
    const result = await searchProducts({ query: 'watch', minPrice: 100, maxPrice: 300 });

    expect(result.products).toHaveLength(1);
    expect(result.products[0].id).toBe(2);
  });

  it('trims results to the limit cap (default 10)', async () => {
    const products = Array.from({ length: 15 }, (_, i) =>
      makeProduct({ id: i + 1, title: `Product ${i + 1}` }),
    );
    vi.stubGlobal('fetch', makeFetchMock(makeProductListResponse(products, 100)));

    const { searchProducts } = await import('../lib/dummyjson-client.js');
    const result = await searchProducts({ query: 'stuff' });

    expect(result.products.length).toBeLessThanOrEqual(10);
  });

  it('trims to custom limit (max 20)', async () => {
    const products = Array.from({ length: 25 }, (_, i) =>
      makeProduct({ id: i + 1, title: `Product ${i + 1}` }),
    );
    vi.stubGlobal('fetch', makeFetchMock(makeProductListResponse(products, 100)));

    const { searchProducts } = await import('../lib/dummyjson-client.js');
    const result = await searchProducts({ query: 'stuff', limit: 25 }); // over max → capped to 20

    expect(result.products.length).toBeLessThanOrEqual(20);
  });

  it('includes appliedFilters in result', async () => {
    vi.stubGlobal('fetch', makeFetchMock(makeProductListResponse([makeProduct()])));

    const { searchProducts } = await import('../lib/dummyjson-client.js');
    const result = await searchProducts({ query: 'phone', maxPrice: 400 });

    expect(result.appliedFilters.query).toBe('phone');
    expect(result.appliedFilters.maxPrice).toBe(400);
  });
});

// ─── searchProducts tool: zero-result fallback ────────────────────────────────

describe('searchProducts: zero-result fallback logic', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('retries with last keyword when initial query returns empty', async () => {
    // First call returns empty; second call returns a product
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => makeProductListResponse([]),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => makeProductListResponse([makeProduct({ id: 99, title: 'Cool Gadget' })]),
      });
    vi.stubGlobal('fetch', fetchMock);

    const { searchProducts } = await import('../lib/dummyjson-client.js');
    const result = await searchProducts({ query: 'cheap cool gadget' });

    // Should have retried
    expect(fetchMock).toHaveBeenCalledTimes(2);
    // The fallback query should use last keyword: 'gadget'
    const fallbackUrl = fetchMock.mock.calls[1][0] as string;
    expect(fallbackUrl).toContain('q=gadget');

    expect(result.products).toHaveLength(1);
    expect(result.products[0].id).toBe(99);
    expect(result.hint).toBeUndefined(); // found products, so no hint
  });

  it('returns hint when both initial and fallback return empty', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => makeProductListResponse([]),
    });
    vi.stubGlobal('fetch', fetchMock);

    const { searchProducts } = await import('../lib/dummyjson-client.js');
    const result = await searchProducts({ query: 'cheap cool gadget' });

    expect(result.products).toHaveLength(0);
    expect(result.totalAvailable).toBe(0);
    expect(result.hint).toBeDefined();
    expect(result.hint).toContain('No products found');
  });

  it('returns empty + hint immediately when single-word query returns nothing', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => makeProductListResponse([]),
    });
    vi.stubGlobal('fetch', fetchMock);

    const { searchProducts } = await import('../lib/dummyjson-client.js');
    // Single-word query: no separate fallback possible (fallbackKeyword === query)
    const result = await searchProducts({ query: 'xyznotfound' });

    // Should only call fetch once (no retry since fallback === query)
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.hint).toBeDefined();
  });
});

// ─── browseCategory tool: logic ───────────────────────────────────────────────

describe('browseCategory: price filtering and sorting', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('applies local maxPrice filter after fetching', async () => {
    const products = [
      makeProduct({ id: 1, price: 99, category: 'smartphones' }),
      makeProduct({ id: 2, price: 1200, category: 'smartphones' }),
    ];
    vi.stubGlobal('fetch', makeFetchMock(makeProductListResponse(products)));

    const { browseCategory } = await import('../lib/dummyjson-client.js');
    const result = await browseCategory({ category: 'smartphones', maxPrice: 500 });

    expect(result.products).toHaveLength(1);
    expect(result.products[0].id).toBe(1);
  });

  it('applies local minPrice filter after fetching', async () => {
    const products = [
      makeProduct({ id: 1, price: 50, category: 'laptops' }),
      makeProduct({ id: 2, price: 800, category: 'laptops' }),
    ];
    vi.stubGlobal('fetch', makeFetchMock(makeProductListResponse(products)));

    const { browseCategory } = await import('../lib/dummyjson-client.js');
    const result = await browseCategory({ category: 'laptops', minPrice: 100 });

    expect(result.products).toHaveLength(1);
    expect(result.products[0].id).toBe(2);
  });

  it('passes sortBy and order through to the URL', async () => {
    const fetchMock = makeFetchMock(makeProductListResponse([makeProduct()]));
    vi.stubGlobal('fetch', fetchMock);

    const { browseCategory } = await import('../lib/dummyjson-client.js');
    await browseCategory({ category: 'laptops', sortBy: 'price', order: 'asc' });

    const url = fetchMock.mock.calls[0][0] as string;
    expect(url).toContain('sortBy=price');
    expect(url).toContain('order=asc');
  });

  it('includes applied filters in result', async () => {
    vi.stubGlobal('fetch', makeFetchMock(makeProductListResponse([makeProduct()])));

    const { browseCategory } = await import('../lib/dummyjson-client.js');
    const result = await browseCategory({
      category: 'laptops',
      sortBy: 'price',
      order: 'asc',
      maxPrice: 800,
    });

    expect(result.appliedFilters.category).toBe('laptops');
    expect(result.appliedFilters.sortBy).toBe('price');
    expect(result.appliedFilters.order).toBe('asc');
    expect(result.appliedFilters.maxPrice).toBe(800);
  });

  it('trims to cap limit', async () => {
    const products = Array.from({ length: 20 }, (_, i) =>
      makeProduct({ id: i + 1, category: 'beauty' }),
    );
    vi.stubGlobal('fetch', makeFetchMock(makeProductListResponse(products)));

    const { browseCategory } = await import('../lib/dummyjson-client.js');
    const result = await browseCategory({ category: 'beauty', limit: 6 });

    expect(result.products).toHaveLength(6);
  });
});

// ─── browseCategoryTool: Zod enum validation ──────────────────────────────────

describe('browseCategoryTool: category enum validation', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('rejects an invalid category slug via Zod enum', async () => {
    // The tool inputSchema uses z.enum(CATEGORY_SLUGS). Test via StandardSchemaV1 interface.
    const { browseCategoryTool } = await import('../tools/shopping-tools.js');
    const schema = browseCategoryTool.inputSchema as { '~standard': { validate: (v: unknown) => { issues?: unknown[] } } };
    const result = schema['~standard'].validate({ category: 'electronics' }); // not in the 24 slugs
    expect(result.issues).toBeDefined();
    expect(result.issues?.length).toBeGreaterThan(0);
  });

  it('rejects another invented slug', async () => {
    const { browseCategoryTool } = await import('../tools/shopping-tools.js');
    const schema = browseCategoryTool.inputSchema as { '~standard': { validate: (v: unknown) => { issues?: unknown[] } } };
    const result = schema['~standard'].validate({ category: 'clothing' });
    expect(result.issues).toBeDefined();
    expect(result.issues?.length).toBeGreaterThan(0);
  });

  it('accepts a valid category slug', async () => {
    const { browseCategoryTool } = await import('../tools/shopping-tools.js');
    const schema = browseCategoryTool.inputSchema as { '~standard': { validate: (v: unknown) => { issues?: unknown[]; value?: unknown } } };

    const r1 = schema['~standard'].validate({ category: 'laptops' });
    expect(r1.issues).toBeUndefined();

    const r2 = schema['~standard'].validate({ category: 'womens-watches' });
    expect(r2.issues).toBeUndefined();

    const r3 = schema['~standard'].validate({ category: 'beauty' });
    expect(r3.issues).toBeUndefined();
  });
});

// ─── searchProducts: price-filter fallback ────────────────────────────────────

describe('searchProducts: price-filter fallback (no products match constraint)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('maxPrice fallback: returns 5 cheapest when all products exceed maxPrice', async () => {
    const products = [
      makeProduct({ id: 1, price: 1099 }),
      makeProduct({ id: 2, price: 1299 }),
      makeProduct({ id: 3, price: 1499 }),
      makeProduct({ id: 4, price: 1599 }),
      makeProduct({ id: 5, price: 1799 }),
      makeProduct({ id: 6, price: 1999 }),
    ];
    vi.stubGlobal('fetch', makeFetchMock(makeProductListResponse(products)));

    const { searchProducts } = await import('../lib/dummyjson-client.js');
    const result = await searchProducts({ query: 'laptop', maxPrice: 500 });

    // Returns closest alternatives (cheapest 5), NOT empty
    expect(result.products).toHaveLength(5);
    // Sorted ascending by price
    expect(result.products[0].price).toBe(1099);
    expect(result.products[4].price).toBe(1799);
    // hint mentions the constraint
    expect(result.hint).toBeDefined();
    expect(result.hint).toContain('cheapest available');
    // userNote: short, factual, user-toned; names the bound and the actual floor.
    expect(result.userNote).toBeDefined();
    expect(result.userNote).toContain('under $500');
    expect(result.userNote).toContain('1099');
    // No imperative verbs — userNote is descriptive, not an instruction to the model.
    expect(result.userNote).not.toMatch(/\btell\b/i);
    // appliedFilters is truthful
    expect(result.appliedFilters.maxPrice).toBe(500);
  });

  it('minPrice fallback: returns 5 most expensive when all products are below minPrice', async () => {
    const products = [
      makeProduct({ id: 1, price: 10 }),
      makeProduct({ id: 2, price: 20 }),
      makeProduct({ id: 3, price: 30 }),
      makeProduct({ id: 4, price: 40 }),
      makeProduct({ id: 5, price: 50 }),
      makeProduct({ id: 6, price: 60 }),
    ];
    vi.stubGlobal('fetch', makeFetchMock(makeProductListResponse(products)));

    const { searchProducts } = await import('../lib/dummyjson-client.js');
    const result = await searchProducts({ query: 'watch', minPrice: 100 });

    // Returns closest alternatives (most expensive 5), NOT empty
    expect(result.products).toHaveLength(5);
    // Sorted descending by price
    expect(result.products[0].price).toBe(60);
    expect(result.products[4].price).toBe(20);
    // hint mentions the constraint
    expect(result.hint).toBeDefined();
    expect(result.hint).toContain('most expensive available');
    // userNote: names the bound and the actual ceiling.
    expect(result.userNote).toBeDefined();
    expect(result.userNote).toContain('over $100');
    expect(result.userNote).toContain('60');
    expect(result.userNote).not.toMatch(/\btell\b/i);
    // appliedFilters is truthful
    expect(result.appliedFilters.minPrice).toBe(100);
  });

  it('both-bounds fallback: returns 5 cheapest ascending and hint names both bounds', async () => {
    const products = [
      makeProduct({ id: 1, price: 500 }),
      makeProduct({ id: 2, price: 600 }),
      makeProduct({ id: 3, price: 700 }),
      makeProduct({ id: 4, price: 800 }),
      makeProduct({ id: 5, price: 900 }),
      makeProduct({ id: 6, price: 1000 }),
    ];
    vi.stubGlobal('fetch', makeFetchMock(makeProductListResponse(products)));

    const { searchProducts } = await import('../lib/dummyjson-client.js');
    // Range $50–$200 matches nothing (all products are $500+)
    const result = await searchProducts({ query: 'laptop', minPrice: 50, maxPrice: 200 });

    // Returns closest alternatives (cheapest 5), NOT empty
    expect(result.products).toHaveLength(5);
    // Sorted ascending by price
    expect(result.products[0].price).toBe(500);
    expect(result.products[4].price).toBe(900);
    // hint must name BOTH bounds
    expect(result.hint).toBeDefined();
    expect(result.hint).toContain('50');
    expect(result.hint).toContain('200');
    // userNote: names both bounds and the actual range floor/ceiling.
    expect(result.userNote).toBeDefined();
    expect(result.userNote).toContain('$50');
    expect(result.userNote).toContain('$200');
    expect(result.userNote).toContain('500'); // actual floor
    expect(result.userNote).not.toMatch(/\btell\b/i);
    // appliedFilters are truthful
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
    // No fallback hint — uses the "no products found" hint
    expect(result.hint).toContain('No products found');
    // userNote present on the zero-results path, short and factual.
    expect(result.userNote).toBe('No matches for this search.');
  });
});

// ─── browseCategory: price-filter fallback ────────────────────────────────────

describe('browseCategory: price-filter fallback (no products match constraint)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('maxPrice fallback: returns 5 cheapest when all products exceed maxPrice', async () => {
    const products = [
      makeProduct({ id: 1, price: 1099, category: 'laptops' }),
      makeProduct({ id: 2, price: 1299, category: 'laptops' }),
      makeProduct({ id: 3, price: 1499, category: 'laptops' }),
      makeProduct({ id: 4, price: 1599, category: 'laptops' }),
      makeProduct({ id: 5, price: 1799, category: 'laptops' }),
      makeProduct({ id: 6, price: 1999, category: 'laptops' }),
    ];
    vi.stubGlobal('fetch', makeFetchMock(makeProductListResponse(products)));

    const { browseCategory } = await import('../lib/dummyjson-client.js');
    const result = await browseCategory({ category: 'laptops', maxPrice: 500 });

    // Returns closest alternatives (cheapest 5), NOT empty
    expect(result.products).toHaveLength(5);
    // Sorted ascending by price
    expect(result.products[0].price).toBe(1099);
    expect(result.products[4].price).toBe(1799);
    // hint mentions the constraint
    expect(result.hint).toBeDefined();
    expect(result.hint).toContain('cheapest available');
    // userNote: short, factual, names the bound and the actual floor.
    expect(result.userNote).toBeDefined();
    expect(result.userNote).toContain('under $500');
    expect(result.userNote).toContain('1099');
    expect(result.userNote).not.toMatch(/\btell\b/i);
    // appliedFilters is truthful
    expect(result.appliedFilters.maxPrice).toBe(500);
    expect(result.totalAvailable).toBe(5);
  });

  it('minPrice fallback: returns 5 most expensive when all products are below minPrice', async () => {
    const products = [
      makeProduct({ id: 1, price: 5, category: 'beauty' }),
      makeProduct({ id: 2, price: 10, category: 'beauty' }),
      makeProduct({ id: 3, price: 15, category: 'beauty' }),
      makeProduct({ id: 4, price: 20, category: 'beauty' }),
      makeProduct({ id: 5, price: 25, category: 'beauty' }),
      makeProduct({ id: 6, price: 30, category: 'beauty' }),
    ];
    vi.stubGlobal('fetch', makeFetchMock(makeProductListResponse(products)));

    const { browseCategory } = await import('../lib/dummyjson-client.js');
    const result = await browseCategory({ category: 'beauty', minPrice: 100 });

    // Returns closest alternatives (most expensive 5), NOT empty
    expect(result.products).toHaveLength(5);
    // Sorted descending by price
    expect(result.products[0].price).toBe(30);
    expect(result.products[4].price).toBe(10);
    // hint mentions the constraint
    expect(result.hint).toBeDefined();
    expect(result.hint).toContain('most expensive available');
    // userNote: names the bound and the actual ceiling.
    expect(result.userNote).toBeDefined();
    expect(result.userNote).toContain('over $100');
    expect(result.userNote).toContain('30');
    expect(result.userNote).not.toMatch(/\btell\b/i);
    expect(result.appliedFilters.minPrice).toBe(100);
  });

  it('both-bounds fallback: returns 5 cheapest ascending and hint names both bounds', async () => {
    const products = [
      makeProduct({ id: 1, price: 800, category: 'laptops' }),
      makeProduct({ id: 2, price: 900, category: 'laptops' }),
      makeProduct({ id: 3, price: 1000, category: 'laptops' }),
      makeProduct({ id: 4, price: 1100, category: 'laptops' }),
      makeProduct({ id: 5, price: 1200, category: 'laptops' }),
      makeProduct({ id: 6, price: 1300, category: 'laptops' }),
    ];
    vi.stubGlobal('fetch', makeFetchMock(makeProductListResponse(products)));

    const { browseCategory } = await import('../lib/dummyjson-client.js');
    // Range $100–$500 matches nothing (all products are $800+)
    const result = await browseCategory({ category: 'laptops', minPrice: 100, maxPrice: 500 });

    // Returns closest alternatives (cheapest 5), NOT empty
    expect(result.products).toHaveLength(5);
    // Sorted ascending by price
    expect(result.products[0].price).toBe(800);
    expect(result.products[4].price).toBe(1200);
    // hint must name BOTH bounds
    expect(result.hint).toBeDefined();
    expect(result.hint).toContain('100');
    expect(result.hint).toContain('500');
    // userNote: names both bounds and the actual range.
    expect(result.userNote).toBeDefined();
    expect(result.userNote).toContain('$100');
    expect(result.userNote).toContain('$500');
    expect(result.userNote).toContain('800'); // actual floor
    expect(result.userNote).not.toMatch(/\btell\b/i);
    // appliedFilters are truthful
    expect(result.appliedFilters.minPrice).toBe(100);
    expect(result.appliedFilters.maxPrice).toBe(500);
    expect(result.totalAvailable).toBe(5);
  });

  it('genuinely-empty path (category has no products) keeps original behavior', async () => {
    vi.stubGlobal('fetch', makeFetchMock(makeProductListResponse([])));

    const { browseCategory } = await import('../lib/dummyjson-client.js');
    const result = await browseCategory({ category: 'laptops', maxPrice: 100 });

    // No fallback — original empty result
    expect(result.products).toHaveLength(0);
    expect(result.totalAvailable).toBe(0);
    // No hint because there were no unfiltered products either
    expect(result.hint).toBeUndefined();
    // No userNote on the genuinely-empty category path.
    expect(result.userNote).toBeUndefined();
  });

  it('catalog-unreachable failure carries NO userNote (model apology covers it)', async () => {
    // Both attempts fail → catalogUnreachable. The model apologizes; the empty
    // product list means the UI section is not rendered, so there is nothing to
    // surface a userNote on.
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ECONNRESET')));

    const { browseCategory } = await import('../lib/dummyjson-client.js');
    const result = await browseCategory({ category: 'laptops' });

    expect(result.products).toHaveLength(0);
    expect(result.hint).toContain('unreachable');
    expect(result.userNote).toBeUndefined();
  }, 10_000);
});

// ─── DummyJSON client: retry logic ────────────────────────────────────────────

describe('DummyJSON client: retry on fetch failure', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns structured failure when fetch rejects twice', async () => {
    // Use real timers: mockRejectedValue resolves synchronously, so the 300 ms
    // retry delay is the only real wait.  No fake timers needed.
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
      if (callCount === 1) {
        return Promise.reject(new Error('ECONNRESET: temporary failure'));
      }
      return Promise.resolve({
        ok: true,
        json: async () => makeProductListResponse([product]),
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const { searchProducts } = await import('../lib/dummyjson-client.js');
    const result = await searchProducts({ query: 'laptop' });

    expect(result.products).toHaveLength(1);
    expect(result.products[0].id).toBe(7);
    expect(result.hint).toBeUndefined();
  }, 10_000);
});

// ─── error-messages: classification ──────────────────────────────────────────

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
    expect(classifyErrorMessage('ECONNRESET: connection reset by peer')).toContain("reach the AI service");
    expect(classifyErrorMessage('ENOTFOUND api.openai.com')).toContain("reach the AI service");
    expect(classifyErrorMessage('ETIMEDOUT')).toContain("reach the AI service");
    expect(classifyErrorMessage('ECONNREFUSED 127.0.0.1:11434')).toContain("reach the AI service");
    expect(classifyErrorMessage('fetch failed')).toContain("reach the AI service");
    expect(classifyErrorMessage('Cannot connect to server')).toContain("reach the AI service");
  });

  it('returns fallback for unknown errors', async () => {
    const { classifyErrorMessage } = await import('../lib/error-messages.js');
    expect(classifyErrorMessage('some unexpected error happened')).toContain('went wrong');
    expect(classifyErrorMessage('')).toContain('went wrong');
  });
});
