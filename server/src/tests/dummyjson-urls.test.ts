/** URL construction, timeout/abort, and Zod rejection of malformed responses. */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  makeProduct,
  makeProductListResponse,
  makeFetchMock,
  makeHangingFetch,
  SELECT_FIELDS,
} from './fixtures/products.js';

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
    expect(url).toContain('limit=20'); // fetchLimit = Math.max(20, cap=5)
  });
});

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

    const { fetch, wasAborted } = makeHangingFetch();
    vi.stubGlobal('fetch', fetch);

    const { searchProducts } = await import('../lib/dummyjson-client.js');
    const promise = searchProducts({ query: 'laptop' });

    // Advance past both 5 s abort timeouts and the 300 ms retry delay.
    await vi.advanceTimersByTimeAsync(15000);

    const result = await promise;
    expect(result.products).toEqual([]);
    expect(result.hint).toContain('unreachable');
    expect(wasAborted()).toBe(true);

    vi.useRealTimers();
  });
});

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
    const badProduct = { id: 1, title: 'Missing price' };
    vi.stubGlobal('fetch', makeFetchMock({ products: [badProduct], total: 1 }));

    const { searchProducts } = await import('../lib/dummyjson-client.js');
    await expect(searchProducts({ query: 'laptop' })).rejects.toThrow();
  });

  it('rejects response where total is a string', async () => {
    vi.stubGlobal('fetch', makeFetchMock({ products: [makeProduct()], total: 'not-a-number' }));

    const { searchProducts } = await import('../lib/dummyjson-client.js');
    await expect(searchProducts({ query: 'laptop' })).rejects.toThrow();
  });

  it('returns structured failure on HTTP error status (via retry path)', async () => {
    // Both attempts return HTTP 500 → fetchJSONWithRetry returns null → unreachable.
    vi.stubGlobal('fetch', makeFetchMock({}, 500));
    const { searchProducts } = await import('../lib/dummyjson-client.js');
    const result = await searchProducts({ query: 'laptop' });
    expect(result.products).toEqual([]);
    expect(result.hint).toContain('unreachable');
  }, 10_000);
});

describe('browseCategoryTool: category enum validation', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('rejects an invalid category slug via Zod enum', async () => {
    const { browseCategoryTool } = await import('../tools/shopping-tools.js');
    const schema = browseCategoryTool.inputSchema as { '~standard': { validate: (v: unknown) => { issues?: unknown[] } } };
    const result = schema['~standard'].validate({ category: 'electronics' });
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

    expect(schema['~standard'].validate({ category: 'laptops' }).issues).toBeUndefined();
    expect(schema['~standard'].validate({ category: 'womens-watches' }).issues).toBeUndefined();
    expect(schema['~standard'].validate({ category: 'beauty' }).issues).toBeUndefined();
  });
});
