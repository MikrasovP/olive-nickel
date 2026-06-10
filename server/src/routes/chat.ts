import { registerApiRoute } from '@mastra/core/server';
import { handleChatStream } from '@mastra/ai-sdk';
import type { Context } from 'hono';
import { z } from 'zod';
import { shoppingMemory } from '../agent/shopping-agent.js';
import { classifyErrorMessage } from '../lib/error-messages.js';

const RESOURCE_ID = 'local-user';
const MAX_TITLE_LEN = 60;
const STALL_TIMEOUT_MS = 60_000;

// ─── Request body schema ──────────────────────────────────────────────────────

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ChatMessagePartSchema = z.object({
  type: z.string(),
  text: z.string().optional(),
});

const ChatMessageSchema = z.object({
  role: z.string(),
  parts: z.array(ChatMessagePartSchema).optional(),
  id: z.string().optional(),
});

const ChatRequestSchema = z
  .object({
    threadId: z
      .string()
      .regex(UUID_REGEX, 'threadId must be a valid UUID (e.g. generated via crypto.randomUUID()).'),
    messages: z.array(ChatMessageSchema).min(1, 'messages must be a non-empty array.'),
  })
  .passthrough();

/**
 * Max combined text length of the last user message.
 * Keeps context manageable and prevents abuse.
 */
const MAX_USER_MESSAGE_CHARS = 2000;

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Extracts the first user message text from an AI SDK v5 UIMessage array.
 * UIMessages have a `parts` array; text is in parts with type='text'.
 */
function extractFirstUserText(
  messages: Array<{
    role: string;
    parts?: Array<{ type: string; text?: string }>;
  }>,
): string | undefined {
  const firstUser = messages.find((m) => m.role === 'user');
  if (!firstUser) return undefined;
  if (firstUser.parts) {
    const textPart = firstUser.parts.find((p) => p.type === 'text');
    return textPart?.text;
  }
  return undefined;
}

/**
 * Returns the combined character length of all text parts in the LAST user
 * message. This is what we validate against MAX_USER_MESSAGE_CHARS.
 */
function lastUserMessageLength(
  messages: Array<{
    role: string;
    parts?: Array<{ type: string; text?: string }>;
  }>,
): number {
  const userMessages = messages.filter((m) => m.role === 'user');
  if (userMessages.length === 0) return 0;
  const last = userMessages[userMessages.length - 1];
  if (!last.parts) return 0;
  return last.parts
    .filter((p) => p.type === 'text' && typeof p.text === 'string')
    .reduce((acc, p) => acc + (p.text?.length ?? 0), 0);
}

/**
 * Build a framed SSE error response — the same format the frontend expects for
 * both pre-stream errors (thrown before streaming) and mid-stream errors.
 *
 * Status is always 200 so the browser reads the stream body.
 */
function sseErrorResponse(errorText: string): Response {
  const body = `data: ${JSON.stringify({ type: 'error', errorText })}\n\ndata: [DONE]\n\n`;
  return new Response(body, {
    status: 200,
    headers: {
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache',
      'x-vercel-ai-ui-message-stream': 'v1',
    },
  });
}

/**
 * Wraps a V5UIMessageStream (ReadableStream of JSON objects) into an SSE HTTP
 * Response, mimicking @mastra/ai-sdk's internal createUIMessageStreamResponse.
 *
 * Mid-stream errors are intercepted and their errorText is classified into a
 * user-readable message; the raw error is logged server-side.
 *
 * Stall protection: if no chunk arrives for STALL_TIMEOUT_MS (60 s) a
 * classified error chunk + [DONE] is enqueued and the stream is closed.
 *
 * Crash safety (production incident): the stall timer is a Node timer whose
 * callback runs OUTSIDE the stream pipeline. If the consumer (browser) cancels
 * mid-response — aborted fetch, closed tab — flush() never runs and, without
 * the guards below, the still-armed timer later fires and calls enqueue() on a
 * closed controller, throwing ERR_INVALID_STATE inside the timer callback. That
 * is an uncaught exception in a timer → the whole Node process exits.
 *
 * Three belt-and-braces guards (all applied regardless of platform support):
 *   1. `closed` flag — set on every terminal path (flush, terminate, cancel,
 *      and the timer's own fire). The timer callback bails immediately if set.
 *   2. try/catch around the timer's enqueue/terminate so a stray enqueue on a
 *      closed controller can never escape into the runtime.
 *   3. cancel(reason) hook — Node 22.16's TransformStream transformer DOES
 *      support the spec `cancel` hook (verified empirically: on reader.cancel()
 *      `cancel` fires and `flush` does not). We use it to clear the timer the
 *      instant the consumer goes away, rather than waiting up to 60 s.
 */
export function toSSEResponse(
  stream: ReadableStream,
  logger?: { error?: (message: string, ...args: unknown[]) => void } | null,
): Response {
  let stallTimer: ReturnType<typeof setTimeout> | null = null;
  // Set on any terminal path. Once true, the stall timer callback must do
  // nothing — the controller is (or is about to be) closed.
  let closed = false;

  const clearStallTimer = (): void => {
    if (stallTimer !== null) {
      clearTimeout(stallTimer);
      stallTimer = null;
    }
  };

  const armStallTimer = (controller: TransformStreamDefaultController<string>): void => {
    clearStallTimer();
    stallTimer = setTimeout(() => {
      stallTimer = null;
      // Guard 1: never touch a controller that has already terminated/cancelled.
      if (closed) return;
      // Guard 2: a timer callback must NEVER be able to crash the process.
      try {
        const errorText = classifyErrorMessage('ETIMEDOUT');
        controller.enqueue(
          `data: ${JSON.stringify({ type: 'error', errorText })}\n\n`,
        );
        controller.enqueue('data: [DONE]\n\n');
        // After terminate() flush() will NOT run, so mark closed here.
        closed = true;
        controller.terminate();
      } catch (err) {
        // Controller was already closed/cancelled between the flag check and
        // here (or terminate raced). Swallow — must not propagate out of a timer.
        closed = true;
        const log = logger?.error ?? console.error;
        log('stall-timer enqueue on closed stream (suppressed)', { err });
      }
    }, STALL_TIMEOUT_MS);
  };

  const sseStream = stream.pipeThrough(
    new TransformStream<unknown, string>({
      start(controller) {
        // Arm the stall timer as soon as we start reading.
        armStallTimer(controller);
      },

      transform(part: unknown, controller: TransformStreamDefaultController<string>) {
        // Reset stall timer on every chunk.
        armStallTimer(controller);

        // Classify mid-stream error chunks.
        if (
          part !== null &&
          typeof part === 'object' &&
          (part as Record<string, unknown>)['type'] === 'error'
        ) {
          const raw =
            String((part as Record<string, unknown>)['errorText'] ?? '');
          logger?.error?.('mid-stream error from Mastra', { raw });
          const userText = classifyErrorMessage(raw);
          controller.enqueue(
            `data: ${JSON.stringify({ type: 'error', errorText: userText })}\n\n`,
          );
          return;
        }

        controller.enqueue(`data: ${JSON.stringify(part)}\n\n`);
      },

      flush(controller: TransformStreamDefaultController<string>) {
        closed = true;
        clearStallTimer();
        controller.enqueue('data: [DONE]\n\n');
      },

      // Fires when the CONSUMER cancels (aborted fetch / closed tab). flush()
      // does not run on this path, so without clearing the timer here it would
      // fire later and crash the process. Verified on Node 22.16.
      cancel() {
        closed = true;
        clearStallTimer();
      },
    }),
  );

  return new Response(sseStream.pipeThrough(new TextEncoderStream()), {
    status: 200,
    headers: {
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache',
      connection: 'keep-alive',
      'x-vercel-ai-ui-message-stream': 'v1',
      'x-accel-buffering': 'no',
    },
  });
}

// ─── Route handler ────────────────────────────────────────────────────────────

export const chatRouteHandler = registerApiRoute('/chat', {
  method: 'POST',
  requiresAuth: false,
  handler: async (c: Context) => {
    const mastra = c.get('mastra') as import('@mastra/core').Mastra;
    const logger = mastra.getLogger();

    // ── Reject obviously oversized bodies before JSON parsing ─────────────────
    const contentLength = Number(c.req.header('content-length') ?? '0');
    if (contentLength > 100_000) {
      return sseErrorResponse(
        'Your request is too large. Please shorten your message and try again.',
      );
    }

    // ── Parse & validate the request body ─────────────────────────────────────
    let rawBody: unknown;
    try {
      rawBody = await c.req.json();
    } catch {
      return sseErrorResponse('Invalid JSON in request body.');
    }

    const parsed = ChatRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      const field = firstIssue?.path?.join('.') ?? 'request';
      const msg = firstIssue?.message ?? 'Invalid request.';
      return sseErrorResponse(`Invalid ${field}: ${msg}`);
    }

    const body = parsed.data as {
      threadId: string;
      messages: Array<{
        role: string;
        parts?: Array<{ type: string; text?: string }>;
        id?: string;
      }>;
      [key: string]: unknown;
    };
    const { messages, threadId, ...rest } = body;

    // ── Validate last user message length ─────────────────────────────────────
    const lastLen = lastUserMessageLength(messages);
    if (lastLen > MAX_USER_MESSAGE_CHARS) {
      return sseErrorResponse(
        'Your message is too long — please keep it under 2,000 characters.',
      );
    }

    // ── Ensure the thread exists; create if first-time message ────────────────
    let thread = await shoppingMemory.getThreadById({ threadId });
    if (!thread) {
      thread = await shoppingMemory.createThread({
        threadId,
        resourceId: RESOURCE_ID,
        title: 'New chat',
      });
    }

    // ── Set thread title from the first user message if still default ─────────
    if (thread.title === 'New chat' || !thread.title) {
      const firstUserText = extractFirstUserText(messages);
      if (firstUserText) {
        const title = firstUserText.slice(0, MAX_TITLE_LEN);
        await shoppingMemory.updateThread({
          id: threadId,
          title,
          metadata: (thread.metadata as Record<string, unknown>) ?? {},
        });
      }
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const streamFn = handleChatStream as (opts: any) => Promise<ReadableStream>;
    try {
      const stream = await streamFn({
        mastra,
        agentId: 'shoppingAssistant',
        params: {
          ...rest,
          messages,
          memory: {
            thread: threadId,
            resource: RESOURCE_ID,
          },
          // Worst path is now a multi-intent turn: 2 retrieval calls + 2 showProducts calls +
          // suggestFollowUps + final text. 7 leaves margin so the closing text is never silently
          // truncated (the loop exits early on any no-tool step, so normal turns are unaffected).
          maxSteps: 7,
        },
        version: 'v5',
      });

      return toSSEResponse(stream, logger);
    } catch (err) {
      // Errors thrown before the stream exists (agent lookup, synchronous
      // stream setup) get the same SSE framing as mid-stream errors, so the
      // client always surfaces them through its normal error state.
      logger?.error?.('chat route failed before streaming', { err });
      const raw = err instanceof Error ? err.message : 'Failed to start chat stream';
      return sseErrorResponse(classifyErrorMessage(raw));
    }
  },
});
