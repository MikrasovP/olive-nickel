import { describe, expect, it } from 'vitest';
import { relativeTime } from './utils';

describe('relativeTime', () => {
  it('returns a non-empty suffixed string for a valid date', () => {
    const result = relativeTime(new Date(Date.now() - 60_000).toISOString());
    expect(result).not.toBe('');
    // addSuffix: true yields "... ago" / "in ..." phrasing.
    expect(result).toMatch(/ago|in /);
  });

  it('handles a valid date a while in the past', () => {
    const result = relativeTime('2024-01-01T10:00:00Z');
    expect(result).not.toBe('');
    expect(result).toContain('ago');
  });

  it('returns "" for an unparseable string', () => {
    expect(relativeTime('not-a-date')).toBe('');
    expect(relativeTime('')).toBe('');
    expect(relativeTime('garbage-garbage')).toBe('');
  });
});
