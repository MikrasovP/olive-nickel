import { describe, expect, it } from 'vitest';
import { extractFollowUps } from './followUps';

function followUpsPart(output: unknown, state = 'output-available') {
  return { type: 'tool-suggestFollowUps', state, output };
}

describe('extractFollowUps', () => {
  it('returns suggestions from an output-available part', () => {
    const parts = [
      { type: 'text' },
      followUpsPart({ suggestions: ['Cheaper options', 'Compare battery'] }),
    ];
    expect(extractFollowUps(parts)).toEqual(['Cheaper options', 'Compare battery']);
  });

  it('ignores parts that are not output-available', () => {
    expect(extractFollowUps([followUpsPart({ suggestions: ['x'] }, 'input-streaming')])).toEqual([]);
    expect(extractFollowUps([followUpsPart({ suggestions: ['x'] }, 'input-available')])).toEqual([]);
  });

  it('ignores non-followups part types', () => {
    const parts = [
      { type: 'tool-showProducts', state: 'output-available', output: { suggestions: ['x'] } },
      { type: 'text' },
    ];
    expect(extractFollowUps(parts)).toEqual([]);
  });

  it('trims and drops empty / whitespace-only strings', () => {
    const parts = [followUpsPart({ suggestions: ['  Keep  ', '', '   ', 'Trim me '] })];
    expect(extractFollowUps(parts)).toEqual(['Keep', 'Trim me']);
  });

  it('filters out non-string entries', () => {
    const parts = [followUpsPart({ suggestions: ['ok', 42, null, { a: 1 }, 'two'] })];
    expect(extractFollowUps(parts)).toEqual(['ok', 'two']);
  });

  it('caps at three suggestions per part', () => {
    const parts = [followUpsPart({ suggestions: ['a', 'b', 'c', 'd', 'e'] })];
    expect(extractFollowUps(parts)).toEqual(['a', 'b', 'c']);
  });

  it('returns [] for missing / malformed output', () => {
    expect(extractFollowUps([followUpsPart(undefined)])).toEqual([]);
    expect(extractFollowUps([followUpsPart({})])).toEqual([]);
    expect(extractFollowUps([followUpsPart({ suggestions: 'not-an-array' })])).toEqual([]);
    expect(extractFollowUps([])).toEqual([]);
  });

  it('concatenates suggestions across multiple followups parts', () => {
    const parts = [
      followUpsPart({ suggestions: ['a', 'b'] }),
      followUpsPart({ suggestions: ['c'] }),
    ];
    expect(extractFollowUps(parts)).toEqual(['a', 'b', 'c']);
  });
});
