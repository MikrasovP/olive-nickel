/** Price filtering, caps, field mapping, and totalAvailable semantics. */

import { describe, it, expect, vi, afterEach } from 'vitest';
import { makeProduct, makeProductListResponse, makeFetchMock } from './fixtures/products.js';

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

    expect(result.products).toHaveLength(2);
    expect(result.totalAvailable).toBe(2);
  });
});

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

    expect(result.products.every((p) => p.price <= 500)).toBe(true);
    expect(result.products.map((p) => p.id)).toContain(1);
    expect(result.products.map((p) => p.id)).toContain(2);
    expect(result.products.map((p) => p.id)).not.toContain(3);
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

    expect(result.products.every((p) => p.price >= 100)).toBe(true);
    expect(result.products.map((p) => p.id)).not.toContain(1);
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
    const products = Array.from({ length: 15 }, (_, i) => makeProduct({ id: i + 1, title: `Product ${i + 1}` }));
    vi.stubGlobal('fetch', makeFetchMock(makeProductListResponse(products, 100)));

    const { searchProducts } = await import('../lib/dummyjson-client.js');
    const result = await searchProducts({ query: 'stuff' });

    expect(result.products.length).toBeLessThanOrEqual(10);
  });

  it('trims to custom limit (max 20)', async () => {
    const products = Array.from({ length: 25 }, (_, i) => makeProduct({ id: i + 1, title: `Product ${i + 1}` }));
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
    const products = Array.from({ length: 20 }, (_, i) => makeProduct({ id: i + 1, category: 'beauty' }));
    vi.stubGlobal('fetch', makeFetchMock(makeProductListResponse(products)));

    const { browseCategory } = await import('../lib/dummyjson-client.js');
    const result = await browseCategory({ category: 'beauty', limit: 6 });

    expect(result.products).toHaveLength(6);
  });
});
