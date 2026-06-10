/**
 * Follow-up suggestion chips contract (backend `suggestFollowUps` tool):
 *
 *   part.type === 'tool-suggestFollowUps'
 *   when part.state === 'output-available':
 *     part.output === { suggestions: string[] }   // 1–3 strings, ≤60 chars
 *
 *   The input-streaming / input-available states carry no usable suggestions
 *   and render nothing.
 */

interface SuggestFollowUpsPart {
  type: 'tool-suggestFollowUps';
  state?: string;
  output?: unknown;
}

function isSuggestFollowUpsPart(part: { type: string }): part is SuggestFollowUpsPart {
  return part.type === 'tool-suggestFollowUps';
}

function readSuggestions(output: unknown): string[] {
  if (!output || typeof output !== 'object') return [];
  const raw = (output as { suggestions?: unknown }).suggestions;
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((s): s is string => typeof s === 'string')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 3);
}

/**
 * Collect suggestion strings from a message's parts. Only output-available
 * `tool-suggestFollowUps` parts contribute; everything else is ignored.
 */
export function extractFollowUps(parts: ReadonlyArray<{ type: string }>): string[] {
  const out: string[] = [];
  for (const part of parts) {
    if (isSuggestFollowUpsPart(part) && part.state === 'output-available') {
      out.push(...readSuggestions(part.output));
    }
  }
  return out;
}
