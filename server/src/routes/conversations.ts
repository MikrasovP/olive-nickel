import { registerApiRoute } from '@mastra/core/server';
import type { Context } from 'hono';
import { toAISdkV5Messages } from '@mastra/ai-sdk/ui';
import { shoppingMemory } from '../agent/shopping-agent.js';

const RESOURCE_ID = 'local-user';

// ─── Helper: format a StorageThreadType to the contract shape ─────────────────

function formatThread(thread: {
  id: string;
  title?: string | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: thread.id,
    title: thread.title ?? 'New chat',
    createdAt: thread.createdAt.toISOString(),
    updatedAt: thread.updatedAt.toISOString(),
  };
}

// ─── GET /api/conversations ───────────────────────────────────────────────────

export const listConversationsRoute = registerApiRoute('/api/conversations', {
  method: 'GET',
  requiresAuth: false,
  handler: async (c: Context) => {
    const result = await shoppingMemory.listThreads({
      filter: { resourceId: RESOURCE_ID },
      perPage: false,
      orderBy: { field: 'updatedAt', direction: 'DESC' },
    });

    // Filter out threads that have zero stored messages.
    // This is an N+1 query (one recall per thread), which is acceptable at this
    // scale because conversation counts will be small (single user, local DB).
    // Known trade-off: at scale, add a denormalised message-count column.
    const conversations: ReturnType<typeof formatThread>[] = [];
    for (const thread of result.threads) {
      const recalled = await shoppingMemory.recall({
        threadId: thread.id,
        resourceId: RESOURCE_ID,
        perPage: false,
      });
      if (recalled.messages.length > 0) {
        conversations.push(formatThread(thread));
      }
    }

    return c.json({ conversations });
  },
});

// NOTE: POST /api/conversations has been removed.
// The frontend now generates threadIds client-side via crypto.randomUUID() and
// POST /chat creates the thread on first message. There is intentionally no
// server-side creation endpoint.

// ─── GET /api/conversations/:id/messages ─────────────────────────────────────

export const getConversationMessagesRoute = registerApiRoute('/api/conversations/:id/messages', {
  method: 'GET',
  requiresAuth: false,
  handler: async (c: Context) => {
    const threadId = c.req.param('id') as string;

    // Return an empty messages array when the thread doesn't exist yet.
    // The frontend opens client-generated UUIDs before the first message is
    // sent, so a 404 here would break the initial page load.
    const thread = await shoppingMemory.getThreadById({ threadId });
    if (!thread) {
      return c.json({ messages: [] });
    }

    const result = await shoppingMemory.recall({
      threadId,
      resourceId: RESOURCE_ID,
      perPage: false,
    });

    const messages = toAISdkV5Messages(result.messages);
    return c.json({ messages });
  },
});

// ─── DELETE /api/conversations/:id ───────────────────────────────────────────

export const deleteConversationRoute = registerApiRoute('/api/conversations/:id', {
  method: 'DELETE',
  requiresAuth: false,
  handler: async (c: Context) => {
    const threadId = c.req.param('id') as string;

    const thread = await shoppingMemory.getThreadById({ threadId });
    if (!thread) {
      return c.json({ error: 'Thread not found' }, 404);
    }

    await shoppingMemory.deleteThread(threadId);
    return c.json({ ok: true });
  },
});
