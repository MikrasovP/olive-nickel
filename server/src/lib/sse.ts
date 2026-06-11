import { JsonToSseTransformStream, UI_MESSAGE_STREAM_HEADERS } from 'ai';
import { classifyErrorMessage } from './error-messages.js';

const STALL_TIMEOUT_MS = 60_000;

type Logger = { error?: (message: string, ...args: unknown[]) => void } | null;

/**
 * Wrap a V5UIMessage object stream in an SSE Response. A guard TransformStream
 * (stall timer + error classification + crash safety) feeds JsonToSseTransformStream,
 * which does the `data:` framing and final `[DONE]` flush.
 *
 * Crash safety (production incident — full story in tests/sse.test.ts): the stall
 * timer runs outside the pipeline, so on consumer cancel it could enqueue on a
 * closed controller and kill the process. Guarded by a `closed` flag, a try/catch,
 * and a `cancel()` hook that clears the timer.
 */
export function toSSEResponse(stream: ReadableStream, logger?: Logger): Response {
  let stallTimer: ReturnType<typeof setTimeout> | null = null;
  let closed = false;

  const clearStallTimer = (): void => {
    if (stallTimer !== null) {
      clearTimeout(stallTimer);
      stallTimer = null;
    }
  };

  const armStallTimer = (controller: TransformStreamDefaultController<unknown>): void => {
    clearStallTimer();
    stallTimer = setTimeout(() => {
      stallTimer = null;
      if (closed) return;
      try {
        const errorText = classifyErrorMessage('ETIMEDOUT');
        controller.enqueue({ type: 'error', errorText });
        // terminate() means flush() won't run; downstream JsonToSse still emits [DONE].
        closed = true;
        controller.terminate();
      } catch (err) {
        closed = true;
        const log = logger?.error ?? console.error;
        log('stall-timer enqueue on closed stream (suppressed)', { err });
      }
    }, STALL_TIMEOUT_MS);
  };

  const guarded = stream.pipeThrough(
    new TransformStream<unknown, unknown>({
      start(controller) {
        armStallTimer(controller);
      },

      transform(part, controller) {
        armStallTimer(controller);

        if (
          part !== null &&
          typeof part === 'object' &&
          (part as Record<string, unknown>)['type'] === 'error'
        ) {
          const raw = String((part as Record<string, unknown>)['errorText'] ?? '');
          logger?.error?.('mid-stream error from Mastra', { raw });
          controller.enqueue({ type: 'error', errorText: classifyErrorMessage(raw) });
          return;
        }

        controller.enqueue(part);
      },

      flush() {
        closed = true;
        clearStallTimer();
      },

      // Consumer cancel (aborted fetch / closed tab): flush() does not run, so
      // clear the timer here or it fires later and crashes the process.
      cancel() {
        closed = true;
        clearStallTimer();
      },
    }),
  );

  const body = guarded
    .pipeThrough(new JsonToSseTransformStream())
    .pipeThrough(new TextEncoderStream());

  return new Response(body, { status: 200, headers: UI_MESSAGE_STREAM_HEADERS });
}

/** Pre-stream framed SSE error (status 200 so the browser reads the stream body). */
export function sseErrorResponse(errorText: string): Response {
  const body = `data: ${JSON.stringify({ type: 'error', errorText })}\n\ndata: [DONE]\n\n`;
  // Same headers the streaming path uses; the extra connection / x-accel-buffering
  // entries are harmless on this pre-stream error response.
  return new Response(body, { status: 200, headers: UI_MESSAGE_STREAM_HEADERS });
}
