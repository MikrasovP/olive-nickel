/**
 * Regression tests for the SSE stream wrapper in chat.ts (toSSEResponse).
 *
 * Production incident: when the consumer cancels mid-response (aborted fetch /
 * closed tab), flush() never runs, so the 60 s stall timer stayed armed, later
 * fired, and called controller.enqueue() on a closed controller — throwing
 * ERR_INVALID_STATE inside a Node timer callback. An uncaught exception in a
 * timer kills the whole process.
 *
 * These tests prove:
 *   1. Cancelling the reader after one chunk + advancing fake timers past 60 s
 *      does NOT throw and leaves no unhandled rejection (the timer is cleared
 *      via the cancel() hook and guarded by a closed flag + try/catch).
 *   2. The happy-path [DONE] framing still works after the change.
 *   3. A genuine stall (no cancellation) still emits a classified error + [DONE].
 */

import { describe, it, expect, vi, afterEach } from 'vitest';
import { toSSEResponse } from '../routes/chat.js';

const STALL_TIMEOUT_MS = 60_000;

/** Decode a Uint8Array (or string) SSE chunk to text. */
function decode(value: unknown): string {
  if (value instanceof Uint8Array) return new TextDecoder().decode(value);
  return String(value);
}

describe('toSSEResponse: stall-timer crash safety on consumer cancellation', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('does NOT throw when the reader cancels after one chunk and 60 s elapse', async () => {
    vi.useFakeTimers();

    // Track unhandled rejections during the test window — the bug surfaced as a
    // throw inside a timer callback, which would become an uncaught exception.
    const unhandled: unknown[] = [];
    const onUnhandled = (err: unknown) => unhandled.push(err);
    process.on('unhandledRejection', onUnhandled);

    try {
      // Source emits one object, then hangs forever (never closes).
      const source = new ReadableStream({
        start(controller) {
          controller.enqueue({ type: 'text-delta', delta: 'first' });
          // intentionally no close() — simulates a stalled upstream
        },
      });

      const response = toSSEResponse(source);
      const reader = response.body!.getReader();

      // Consume the first chunk...
      const first = await reader.read();
      expect(first.done).toBe(false);
      expect(decode(first.value)).toContain('first');

      // ...then the consumer goes away (aborted fetch / closed tab).
      await reader.cancel('client-aborted');

      // Flush any microtasks queued by the cancel propagation.
      await Promise.resolve();
      await Promise.resolve();

      // Advance well past the 60 s stall timeout. With the bug, the still-armed
      // timer would fire here and throw ERR_INVALID_STATE on enqueue.
      await vi.advanceTimersByTimeAsync(STALL_TIMEOUT_MS + 5_000);
      await Promise.resolve();
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }

    // The whole point: no unhandled rejection / thrown timer callback.
    expect(unhandled).toEqual([]);
  });

  it('clears the stall timer on cancel (no pending timers remain)', async () => {
    vi.useFakeTimers();

    const source = new ReadableStream({
      start(controller) {
        controller.enqueue({ type: 'text-delta', delta: 'x' });
      },
    });

    const response = toSSEResponse(source);
    const reader = response.body!.getReader();
    await reader.read();

    await reader.cancel('client-aborted');
    await Promise.resolve();
    await Promise.resolve();

    // After cancellation the stall timer must have been cleared, so there is
    // no pending timer left to fire.
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('toSSEResponse: happy-path framing', () => {
  it('frames each chunk as SSE data and ends with [DONE]', async () => {
    const source = new ReadableStream({
      start(controller) {
        controller.enqueue({ type: 'text-delta', delta: 'hello' });
        controller.enqueue({ type: 'text-delta', delta: ' world' });
        controller.close();
      },
    });

    const response = toSSEResponse(source);
    const text = await response.text();

    expect(text).toContain('data: {"type":"text-delta","delta":"hello"}\n\n');
    expect(text).toContain('data: {"type":"text-delta","delta":" world"}\n\n');
    // Framing terminator is always present on a clean close.
    expect(text.endsWith('data: [DONE]\n\n')).toBe(true);
  });

  it('classifies a mid-stream error chunk and still terminates with [DONE]', async () => {
    const source = new ReadableStream({
      start(controller) {
        controller.enqueue({ type: 'error', errorText: 'ECONNRESET: boom' });
        controller.close();
      },
    });

    const response = toSSEResponse(source);
    const text = await response.text();

    // Raw error string is classified, not leaked verbatim.
    expect(text).toContain('reach the AI service');
    expect(text).not.toContain('ECONNRESET: boom');
    expect(text.endsWith('data: [DONE]\n\n')).toBe(true);
  });
});

describe('toSSEResponse: genuine stall still emits classified error', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('emits a classified timeout error + [DONE] when the source hangs for 60 s (consumer still reading)', async () => {
    vi.useFakeTimers();

    const source = new ReadableStream({
      start(controller) {
        controller.enqueue({ type: 'text-delta', delta: 'partial' });
        // never closes — a real stall while the consumer keeps reading
      },
    });

    const response = toSSEResponse(source);
    const reader = response.body!.getReader();

    const first = await reader.read();
    expect(decode(first.value)).toContain('partial');

    // Kick off the next read BEFORE the timer fires, so the enqueued error +
    // [DONE] are delivered to the consumer.
    const secondP = reader.read();
    await vi.advanceTimersByTimeAsync(STALL_TIMEOUT_MS + 100);

    const second = await secondP;
    expect(second.done).toBe(false);
    expect(decode(second.value)).toContain('reach the AI service');

    // Drain the rest; [DONE] then end-of-stream.
    let sawDone = false;
    for (let i = 0; i < 5; i++) {
      const r = await reader.read();
      if (r.done) break;
      if (decode(r.value).includes('[DONE]')) sawDone = true;
    }
    expect(sawDone).toBe(true);
  });
});
