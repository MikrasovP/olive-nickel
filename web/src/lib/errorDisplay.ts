/**
 * Map a raw error string to safe, user-facing copy for the chat ErrorBanner.
 *
 * The chat error can originate from two very different places:
 *   1. The server — already classified into a user-readable sentence by
 *      server/src/lib/error-messages.ts (`classifyErrorMessage`) and delivered
 *      either as a pre-stream error or a mid-stream error chunk.
 *   2. The client — a thrown JS/React exception (e.g. "Maximum update depth
 *      exceeded", a TypeError, an AI SDK parsing error). These messages are
 *      internal and must NEVER be shown to a user.
 *
 * We allowlist the known server-classified strings and pass them through
 * verbatim; anything else collapses to generic copy (and is logged for
 * debugging). This keeps internal/React error text out of the UI.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * DUPLICATED FROM THE SERVER — keep in sync with
 * server/src/lib/error-messages.ts (`classifyErrorMessage`). These are the exact
 * user-facing strings that function can return. If the server copy changes,
 * update this allowlist too. (The web package can't import across the
 * server/web boundary, so the strings are mirrored here intentionally.)
 * ─────────────────────────────────────────────────────────────────────────────
 */
const SERVER_USER_FACING_MESSAGES: readonly string[] = [
  // 429 / rate-limit / quota
  'The assistant is temporarily over its usage limit. Please try again in a minute.',
  // 401 / invalid api key
  "The server's AI credentials are invalid. Check OPENAI_API_KEY in server/.env.",
  // network (ECONNRESET / ENOTFOUND / ETIMEDOUT / ECONNREFUSED / fetch failed)
  "Couldn't reach the AI service. Check your connection and try again.",
  // generic server fallback (the default branch of classifyErrorMessage)
  'Something went wrong while generating a response. Please try again.',
];

/**
 * Additional user-safe messages that may reach the banner but aren't produced
 * by classifyErrorMessage — e.g. a stall/timeout guard around the stream.
 * Matched case-insensitively as a pattern so minor wording (e.g. a duration)
 * doesn't break the pass-through.
 */
const SAFE_PATTERNS: readonly RegExp[] = [
  // Stall / no-response timeout copy.
  /the (assistant|response) (stalled|timed out|took too long)/i,
  /response timed out/i,
];

export const GENERIC_ERROR_MESSAGE = 'Something went wrong on our side. Please try again.';

/**
 * Returns a user-safe message for the error banner.
 * - Allowlisted server-classified messages (and safe stall/timeout copy) pass
 *   through unchanged.
 * - Everything else (client/React internals, unknown text, empty) becomes the
 *   generic copy, and the raw text is logged to the console for debugging.
 */
export function toUserErrorMessage(raw: string | undefined): string {
  const trimmed = raw?.trim();
  if (!trimmed) return GENERIC_ERROR_MESSAGE;

  if (SERVER_USER_FACING_MESSAGES.includes(trimmed)) return trimmed;
  if (SAFE_PATTERNS.some((re) => re.test(trimmed))) return trimmed;

  // Not allowlisted — treat as internal. Don't surface it; log for debugging.
  console.error('[chat] suppressed non-user-facing error:', trimmed);
  return GENERIC_ERROR_MESSAGE;
}
