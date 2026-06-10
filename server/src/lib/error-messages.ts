/**
 * Classify raw upstream error strings into user-readable messages.
 *
 * Used in two places:
 *  1. The pre-stream catch block in chat.ts (synchronous errors before streaming starts).
 *  2. The TransformStream in toSSEResponse (mid-stream error chunks).
 */

export function classifyErrorMessage(raw: string): string {
  if (/429|rate.?limit|quota|insufficient_quota/i.test(raw)) {
    return 'The assistant is temporarily over its usage limit. Please try again in a minute.';
  }
  if (/401|invalid.*api.?key|incorrect api key/i.test(raw)) {
    return "The server's AI credentials are invalid. Check OPENAI_API_KEY in server/.env.";
  }
  if (/ECONNRESET|ENOTFOUND|ETIMEDOUT|ECONNREFUSED|fetch failed|Cannot connect/i.test(raw)) {
    return "Couldn't reach the AI service. Check your connection and try again.";
  }
  return 'Something went wrong while generating a response. Please try again.';
}
