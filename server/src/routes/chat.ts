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
 */
function toSSEResponse(stream: ReadableStream, logger?: { error?: (message: string, ...args: unknown[]) => void } | null): Response {
  let stallTimer: ReturnType<typeof setTimeout> | null = null;

  const sseStream = stream.pipeThrough(
    new TransformStream<unknown, string>({
      start(controller) {
        // Arm the stall timer as soon as we start reading.
        stallTimer = setTimeout(() => {
          const errorText = classifyErrorMessage('ETIMEDOUT');
          controller.enqueue(
            `data: ${JSON.stringify({ type: 'error', errorText })}\n\n`,
          );
          controller.enqueue('data: [DONE]\n\n');
          controller.terminate();
        }, STALL_TIMEOUT_MS);
      },

      transform(part: unknown, controller: TransformStreamDefaultController<string>) {
        // Reset stall timer on every chunk.
        if (stallTimer !== null) {
          clearTimeout(stallTimer);
          stallTimer = null;
        }
        stallTimer = setTimeout(() => {
          const errorText = classifyErrorMessage('ETIMEDOUT');
          controller.enqueue(
            `data: ${JSON.stringify({ type: 'error', errorText })}\n\n`,
          );
          controller.enqueue('data: [DONE]\n\n');
          controller.terminate();
        }, STALL_TIMEOUT_MS);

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
        if (stallTimer !== null) {
          clearTimeout(stallTimer);
          stallTimer = null;
        }
        controller.enqueue('data: [DONE]\n\n');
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
          // worst path: product call(s) → fallback-hint pivot → suggestFollowUps → final text; 5 leaves
          // one step of margin so the closing text is never silently truncated (the loop exits early
          // on any no-tool step, so normal 3-step turns are unaffected). Eval suite already runs at 5.
          maxSteps: 5,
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
