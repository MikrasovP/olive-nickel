/**
 * Unit tests for the showProducts presentation tool.
 *
 * showProducts is an echo tool (like suggestFollowUps): the UI renders a
 * carousel from output === input === { title, products }. These tests pin the
 * frozen web contract: input schema shape, optional discountPercentage via the
 * nullish convention, the 1–8 product / ≤60-char-title bounds, and the echo.
 */

import { describe, it, expect } from 'vitest';
import { showProductsTool } from '../tools/shopping-tools.js';

// StandardSchemaV1 validate interface (same access pattern as the enum tests).
type StandardSchema = {
  '~standard': {
    validate: (v: unknown) => { issues?: unknown[]; value?: unknown };
  };
};

const inputSchema = showProductsTool.inputSchema as unknown as StandardSchema;

function makeShowProduct(overrides: Record<string, unknown> = {}) {
  return {
    id: 1,
    title: 'Sample Product',
    description: 'A sample product description',
    price: 19.99,
    thumbnail: 'https://cdn.example.com/1.png',
    rating: 4.5,
    discountPercentage: 12.5,
    category: 'beauty',
    ...overrides,
  };
}

describe('showProductsTool: input schema (frozen web contract)', () => {
  it('accepts a valid { title, products } payload', () => {
    const result = inputSchema['~standard'].validate({
      title: 'Fun picks under $30',
      products: [makeShowProduct()],
    });
    expect(result.issues).toBeUndefined();
  });

  it('treats discountPercentage as optional (omitted is fine)', () => {
    const { discountPercentage: _omit, ...noDiscount } = makeShowProduct();
    void _omit;
    const result = inputSchema['~standard'].validate({
      title: 'Picks',
      products: [noDiscount],
    });
    expect(result.issues).toBeUndefined();
  });

  it('normalizes explicit null discountPercentage to undefined (OpenAI emits nulls)', () => {
    const result = inputSchema['~standard'].validate({
      title: 'Picks',
      products: [makeShowProduct({ discountPercentage: null })],
    });
    expect(result.issues).toBeUndefined();
    const value = result.value as { products: Array<Record<string, unknown>> };
    expect(value.products[0].discountPercentage).toBeUndefined();
  });

  it('rejects a title longer than 60 characters', () => {
    const result = inputSchema['~standard'].validate({
      title: 'x'.repeat(61),
      products: [makeShowProduct()],
    });
    expect(result.issues).toBeDefined();
    expect((result.issues ?? []).length).toBeGreaterThan(0);
  });

  it('rejects an empty products array (min 1)', () => {
    const result = inputSchema['~standard'].validate({
      title: 'Picks',
      products: [],
    });
    expect(result.issues).toBeDefined();
    expect((result.issues ?? []).length).toBeGreaterThan(0);
  });

  it('rejects more than 8 products (max 8)', () => {
    const result = inputSchema['~standard'].validate({
      title: 'Picks',
      products: Array.from({ length: 9 }, (_, i) => makeShowProduct({ id: i + 1 })),
    });
    expect(result.issues).toBeDefined();
    expect((result.issues ?? []).length).toBeGreaterThan(0);
  });

  it('accepts exactly 8 products (the cap)', () => {
    const result = inputSchema['~standard'].validate({
      title: 'Picks',
      products: Array.from({ length: 8 }, (_, i) => makeShowProduct({ id: i + 1 })),
    });
    expect(result.issues).toBeUndefined();
  });

  it('rejects a product missing required ProductSummary fields', () => {
    const result = inputSchema['~standard'].validate({
      title: 'Picks',
      products: [{ id: 1, title: 'Missing the rest' }],
    });
    expect(result.issues).toBeDefined();
    expect((result.issues ?? []).length).toBeGreaterThan(0);
  });
});

describe('showProductsTool: execute echoes input', () => {
  it('returns output === input { title, products }', async () => {
    const input = {
      title: 'Watches for her',
      products: [makeShowProduct({ id: 10, category: 'womens-watches' })],
    };
    // Mastra 1.x passes validated input as the first argument.
    const execute = showProductsTool.execute as (i: typeof input) => Promise<typeof input>;
    const output = await execute(input);
    expect(output).toEqual(input);
    expect(output.title).toBe('Watches for her');
    expect(output.products).toHaveLength(1);
    expect(output.products[0].id).toBe(10);
  });
});
