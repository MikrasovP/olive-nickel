import { registerApiRoute } from '@mastra/core/server';
import { handleChatStream } from '@mastra/ai-sdk';
import type { Context } from 'hono';
import { z } from 'zod';
import { shoppingMemory } from '../agent/shopping-agent.js';
import { classifyErrorMessage } from '../lib/error-messages.js';
import { RESOURCE_ID, SHOPPING_AGENT_ID } from '../lib/ids.js';
import { toSSEResponse, sseErrorResponse } from '../lib/sse.js';
import { ensureThreadWithTitle, lastUserMessageLength } from '../services/chat-service.js';
import type { ThreadStore } from '../services/conversation-service.js';

const MAX_USER_MESSAGE_CHARS = 2000;
const MAX_CONTENT_LENGTH = 100_000;

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ChatMessageSchema = z.object({
  role: z.string(),
  parts: z.array(z.object({ type: z.string(), text: z.string().optional() })).optional(),
  id: z.string().optional(),
});

// zod strips unknown keys by default: benign transport extras (id, trigger) are
// silently dropped, but no untrusted client field reaches handleChatStream.
const ChatRequestSchema = z.object({
  threadId: z
    .string()
    .regex(UUID_REGEX, 'threadId must be a valid UUID (e.g. generated via crypto.randomUUID()).'),
  messages: z.array(ChatMessageSchema).min(1, 'messages must be a non-empty array.'),
});

export const chatRouteHandler = registerApiRoute('/chat', {
  method: 'POST',
  requiresAuth: false,
  handler: async (c: Context) => {
    const mastra = c.get('mastra') as import('@mastra/core').Mastra;
    const logger = mastra.getLogger();

    const contentLength = Number(c.req.header('content-length') ?? '0');
    if (contentLength > MAX_CONTENT_LENGTH) {
      return sseErrorResponse(
        'Your request is too large. Please shorten your message and try again.',
      );
    }

    // content-length is absent on chunked requests, so enforce the limit on the read body too.
    let rawBody: unknown;
    try {
      const rawText = await c.req.text();
      if (rawText.length > MAX_CONTENT_LENGTH) {
        return sseErrorResponse(
          'Your request is too large. Please shorten your message and try again.',
        );
      }
      rawBody = JSON.parse(rawText);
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

    const { messages, threadId } = parsed.data;

    if (lastUserMessageLength(messages) > MAX_USER_MESSAGE_CHARS) {
      return sseErrorResponse(
        'Your message is too long — please keep it under 2,000 characters.',
      );
    }

    try {
      // Inside the try so a DB failure here gets SSE error framing, not a raw 500.
      await ensureThreadWithTitle({
        store: shoppingMemory as unknown as ThreadStore,
        threadId,
        messages,
      });

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const streamFn = handleChatStream as (opts: any) => Promise<ReadableStream>;
      const stream = await streamFn({
        mastra,
        agentId: SHOPPING_AGENT_ID,
        params: {
          messages,
          memory: { thread: threadId, resource: RESOURCE_ID },
          // Worst path is a multi-intent turn: 2 retrievals + 2 showProducts +
          // suggestFollowUps + final text. 7 leaves margin so the closing text is
          // never truncated (the loop exits early on any no-tool step).
          maxSteps: 7,
        },
        version: 'v5',
      });

      return toSSEResponse(stream, logger);
    } catch (err) {
      // Pre-stream errors get the same SSE framing (status 200) as mid-stream
      // errors, so the client always surfaces them through its normal error state.
      logger?.error?.('chat route failed before streaming', { err });
      const raw = err instanceof Error ? err.message : 'Failed to start chat stream';
      return sseErrorResponse(classifyErrorMessage(raw));
    }
  },
});
