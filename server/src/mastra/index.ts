import { Mastra } from '@mastra/core';
import { PostgresStore } from '@mastra/pg';
import { shoppingAgent, shoppingMemory } from '../agent/shopping-agent.js';
import { SHOPPING_AGENT_ID } from '../lib/ids.js';
import {
  listConversationsRoute,
  getConversationMessagesRoute,
  deleteConversationRoute,
} from '../routes/conversations.js';
import { chatRouteHandler } from '../routes/chat.js';

if (!process.env.DATABASE_URL) {
  throw new Error(
    'DATABASE_URL is required. Start Postgres with `docker compose up -d` and set ' +
      'DATABASE_URL in server/.env (see server/.env.example).',
  );
}

const storage = new PostgresStore({
  id: 'pg-storage',
  connectionString: process.env.DATABASE_URL,
});

export const mastra = new Mastra({
  agents: {
    [SHOPPING_AGENT_ID]: shoppingAgent,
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
      chatRouteHandler,
      listConversationsRoute,
      getConversationMessagesRoute,
      deleteConversationRoute,
    ],
  },
});
