import { Mastra } from '@mastra/core';
import { shoppingAgent, shoppingMemory } from '../agent/shopping-agent.js';
import {
  listConversationsRoute,
  getConversationMessagesRoute,
  deleteConversationRoute,
} from '../routes/conversations.js';
import { chatRouteHandler } from '../routes/chat.js';

// ─── Storage ──────────────────────────────────────────────────────────────────
// Created synchronously; Mastra initialises it internally on first use.

let storage: import('@mastra/core/storage').MastraCompositeStore;

if (process.env.DATABASE_URL) {
  console.log('[storage] DATABASE_URL detected → using PostgresStore');
  const { PostgresStore } = await import('@mastra/pg');
  storage = new PostgresStore({
    id: 'pg-storage',
    connectionString: process.env.DATABASE_URL,
  });
} else {
  console.log('[storage] No DATABASE_URL → using LibSQLStore (file:./local.db)');
  const { LibSQLStore } = await import('@mastra/libsql');
  storage = new LibSQLStore({
    id: 'libsql-storage',
    url: 'file:./local.db',
  });
}

// ─── Mastra instance ──────────────────────────────────────────────────────────

export const mastra = new Mastra({
  agents: {
    shoppingAssistant: shoppingAgent,
  },
  memory: {
    shoppingMemory,
  },
  storage,
  server: {
    port: 4111,
    host: '0.0.0.0',
    // Move Mastra's built-in /api/* routes to /mastra/* so our custom
    // /api/conversations routes (per the HTTP contract) are not blocked.
    apiPrefix: '/mastra',
    cors: {
      origin: ['http://localhost:5173', 'http://127.0.0.1:5173'],
      allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowHeaders: ['Content-Type', 'Authorization', 'x-mastra-client-type'],
      credentials: false,
    },
    apiRoutes: [
      // Custom /chat route with thread-bound memory
      chatRouteHandler,
      // Conversation management routes
      // NOTE: POST /api/conversations is removed — threadId is now generated
      // client-side (crypto.randomUUID()) and POST /chat creates-if-missing.
      listConversationsRoute,
      getConversationMessagesRoute,
      deleteConversationRoute,
    ],
  },
});
