import { registerApiRoute } from '@mastra/core/server';
import { handleChatStream } from '@mastra/ai-sdk';
import type { Context } from 'hono';
import { shoppingMemory } from '../agent/shopping-agent.js';

const RESOURCE_ID = 'local-user';
const MAX_TITLE_LEN = 60;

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
 * Wraps a V5UIMessageStream (ReadableStream of JSON objects) into an SSE HTTP Response,
 * mimicking @mastra/ai-sdk's internal createUIMessageStreamResponse.
 */
function toSSEResponse(stream: ReadableStream): Response {
  const sseStream = stream.pipeThrough(
    new TransformStream({
      transform(part: unknown, controller: TransformStreamDefaultController<string>) {
        controller.enqueue(`data: ${JSON.stringify(part)}\n\n`);
      },
      flush(controller: TransformStreamDefaultController<string>) {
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

export const chatRouteHandler = registerApiRoute('/chat', {
  method: 'POST',
  requiresAuth: false,
  handler: async (c: Context) => {
    const mastra = c.get('mastra') as import('@mastra/core').Mastra;

    const body = (await c.req.json()) as {
      messages: Array<{
        role: string;
        parts?: Array<{ type: string; text?: string }>;
        id?: string;
      }>;
      threadId: string;
      [key: string]: unknown;
    };

    const { messages, threadId, ...rest } = body;

    if (!threadId) {
      return c.json({ error: 'threadId is required' }, 400);
    }

    // Ensure the thread exists, create if it doesn't (first-time message)
    let thread = await shoppingMemory.getThreadById({ threadId });
    if (!thread) {
      thread = await shoppingMemory.createThread({
        threadId,
        resourceId: RESOURCE_ID,
        title: 'New chat',
      });
    }

    // Set thread title from the first user message if title is still default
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
          maxSteps: 4,
        },
        version: 'v5',
      });

      return toSSEResponse(stream);
    } catch (err) {
      // Errors thrown before the stream exists (agent lookup, synchronous
      // stream setup) get the same SSE framing as mid-stream errors, so the
      // client always surfaces them through its normal error state.
      mastra.getLogger()?.error?.('chat route failed before streaming', { err });
      const message = err instanceof Error ? err.message : 'Failed to start chat stream';
      const body = `data: ${JSON.stringify({ type: 'error', errorText: message })}\n\ndata: [DONE]\n\n`;
      return new Response(body, {
        status: 200,
        headers: {
          'content-type': 'text/event-stream',
          'cache-control': 'no-cache',
          'x-vercel-ai-ui-message-stream': 'v1',
        },
      });
    }
  },
});
