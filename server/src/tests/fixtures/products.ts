import { vi } from 'vitest';

export const SELECT_FIELDS =
  'id,title,description,price,thumbnail,rating,discountPercentage,category';

export type TestProduct = {
  id: number;
  title: string;
  description: string;
  price: number;
  thumbnail: string;
  rating: number;
  discountPercentage: number;
  category: string;
};

export function makeProduct(overrides: Partial<TestProduct> = {}): TestProduct {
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

export function makeProductListResponse(products: TestProduct[], total = products.length) {
  return { products, total, skip: 0, limit: 20 };
}

/** A single-response fetch mock (all calls return the same body/status). */
export function makeFetchMock(responseBody: unknown, status = 200): ReturnType<typeof vi.fn> {
  return vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? 'OK' : 'Error',
    json: vi.fn().mockResolvedValue(responseBody),
  });
}

/**
 * A fetch mock that never resolves until its AbortSignal fires, then rejects
 * with an AbortError. Tracks whether abort was called via the returned ref.
 */
export function makeHangingFetch(): {
  fetch: ReturnType<typeof vi.fn>;
  wasAborted: () => boolean;
} {
  let aborted = false;
  const fetch = vi.fn().mockImplementation((_url: string, opts: { signal: AbortSignal }) => {
    return new Promise<never>((_resolve, reject) => {
      opts.signal.addEventListener('abort', () => {
        aborted = true;
        const err = new Error('The operation was aborted');
        err.name = 'AbortError';
        reject(err);
      });
    });
  });
  return { fetch, wasAborted: () => aborted };
}
