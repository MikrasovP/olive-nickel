import type { ShowProductsOutput } from '../types';

export type ToolPart = {
  type: string;
  state: 'input-streaming' | 'input-available' | 'output-available' | 'output-error';
  output?: unknown;
  errorText?: string;
};

/** Retrieval tools that emit a `ToolOutput` (products + appliedFilters). */
export function isRetrievalToolPart(part: { type: string }): part is ToolPart {
  return part.type === 'tool-searchProducts' || part.type === 'tool-browseCategory';
}

/** The curate-and-display tool. Output === input ShowProductsOutput. */
export function isShowProductsPart(part: { type: string }): part is ToolPart {
  return part.type === 'tool-showProducts';
}

/**
 * True if the message contains a `tool-showProducts` part with a usable,
 * output-available payload (≥1 product). When present, retrieval parts must NOT
 * render their own carousels — the curated set is authoritative.
 */
export function hasCuratedShowProducts(parts: ReadonlyArray<{ type: string }>): boolean {
  return parts.some((p) => {
    if (!isShowProductsPart(p)) return false;
    const part = p as ToolPart;
    if (part.state !== 'output-available') return false;
    const out = part.output as ShowProductsOutput | undefined;
    return !!out && Array.isArray(out.products) && out.products.length > 0;
  });
}
