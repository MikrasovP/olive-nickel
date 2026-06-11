import { registerApiRoute } from '@mastra/core/server';
import type { Context } from 'hono';
import { shoppingMemory } from '../agent/shopping-agent.js';
import {
  listNonEmptyConversations,
  getConversationMessages,
  deleteConversation,
  type ThreadStore,
} from '../services/conversation-service.js';

const store = shoppingMemory as unknown as ThreadStore;

export const listConversationsRoute = registerApiRoute('/api/conversations', {
  method: 'GET',
  requiresAuth: false,
  handler: async (c: Context) => {
    const conversations = await listNonEmptyConversations(store);
    return c.json({ conversations });
  },
});

export const getConversationMessagesRoute = registerApiRoute('/api/conversations/:id/messages', {
  method: 'GET',
  requiresAuth: false,
  handler: async (c: Context) => {
    // Unknown thread → empty list: the frontend opens client-generated UUIDs
    // before the first message is sent, so a 404 would break initial page load.
    const messages = await getConversationMessages(store, c.req.param('id') as string);
    return c.json({ messages });
  },
});

export const deleteConversationRoute = registerApiRoute('/api/conversations/:id', {
  method: 'DELETE',
  requiresAuth: false,
  handler: async (c: Context) => {
    const existed = await deleteConversation(store, c.req.param('id') as string);
    if (!existed) return c.json({ error: 'Thread not found' }, 404);
    return c.json({ ok: true });
  },
});
