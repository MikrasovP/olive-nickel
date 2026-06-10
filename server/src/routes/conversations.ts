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

    const conversations = result.threads.map(formatThread);
    return c.json({ conversations });
  },
});

// ─── POST /api/conversations ──────────────────────────────────────────────────

export const createConversationRoute = registerApiRoute('/api/conversations', {
  method: 'POST',
  requiresAuth: false,
  handler: async (c: Context) => {
    const thread = await shoppingMemory.createThread({
      resourceId: RESOURCE_ID,
      title: 'New chat',
    });

    return c.json({ conversation: formatThread(thread) }, 201);
  },
});

// ─── GET /api/conversations/:id/messages ─────────────────────────────────────

export const getConversationMessagesRoute = registerApiRoute('/api/conversations/:id/messages', {
  method: 'GET',
  requiresAuth: false,
  handler: async (c: Context) => {
    const threadId = c.req.param('id') as string;

    // Verify the thread exists
    const thread = await shoppingMemory.getThreadById({ threadId });
    if (!thread) {
      return c.json({ error: 'Thread not found' }, 404);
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
