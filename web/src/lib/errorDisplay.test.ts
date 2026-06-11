import { afterEach, describe, expect, it, vi } from 'vitest';
import { GENERIC_ERROR_MESSAGE, toUserErrorMessage } from './errorDisplay';

// The exact server-classified strings the banner must pass through verbatim.
// Mirrors SERVER_USER_FACING_MESSAGES in errorDisplay.ts.
const ALLOWLISTED = [
  'The assistant is temporarily over its usage limit. Please try again in a minute.',
  "The server's AI credentials are invalid. Check OPENAI_API_KEY in server/.env.",
  "Couldn't reach the AI service. Check your connection and try again.",
  'Something went wrong while generating a response. Please try again.',
];

afterEach(() => {
  vi.restoreAllMocks();
});

describe('toUserErrorMessage', () => {
  it('passes each allowlisted server string through verbatim', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const msg of ALLOWLISTED) {
      expect(toUserErrorMessage(msg)).toBe(msg);
    }
    // Allowlisted strings must not be logged as suppressed.
    expect(spy).not.toHaveBeenCalled();
  });

  it('passes safe stall/timeout copy through (pattern match)', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const stall = 'The assistant stalled after 30s. Please try again.';
    const timeout = 'The response timed out. Please try again.';
    expect(toUserErrorMessage(stall)).toBe(stall);
    expect(toUserErrorMessage(timeout)).toBe(timeout);
    expect(spy).not.toHaveBeenCalled();
  });

  it('collapses an unknown/raw internal string to the generic copy', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const raw =
      'Maximum update depth exceeded. This can happen when a component repeatedly calls setState.';
    expect(toUserErrorMessage(raw)).toBe(GENERIC_ERROR_MESSAGE);
  });

  it('logs the raw text via console.error for unknown strings', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const raw = 'TypeError: cannot read properties of undefined';
    toUserErrorMessage(raw);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith(
      '[chat] suppressed non-user-facing error:',
      raw,
    );
  });

  it('returns generic copy for undefined without logging', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(toUserErrorMessage(undefined)).toBe(GENERIC_ERROR_MESSAGE);
    expect(spy).not.toHaveBeenCalled();
  });

  it('returns generic copy for empty / whitespace-only without logging', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(toUserErrorMessage('')).toBe(GENERIC_ERROR_MESSAGE);
    expect(toUserErrorMessage('   ')).toBe(GENERIC_ERROR_MESSAGE);
    expect(spy).not.toHaveBeenCalled();
  });

  it('trims surrounding whitespace before matching the allowlist', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const msg = ALLOWLISTED[0];
    expect(toUserErrorMessage(`  ${msg}  `)).toBe(msg);
    expect(spy).not.toHaveBeenCalled();
  });
});
