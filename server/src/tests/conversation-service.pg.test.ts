/**
 * Storage contract tests: the REAL conversation-service functions against a real
 * Memory + PostgresStore. Run via `npm run test:integration` — Postgres is a hard
 * requirement (no skipping). Uses a dedicated `shopping_copilot_test` database so
 * the dev DB is never touched; created threads are cleaned up between tests.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { Client } from 'pg';
import { Memory } from '@mastra/memory';
import { PostgresStore } from '@mastra/pg';
import type { MastraMessageContentV2 } from '@mastra/core/agent';
import {
  listNonEmptyConversations,
  getConversationMessages,
  deleteConversation,
  type ThreadStore,
} from '../services/conversation-service.js';
import { RESOURCE_ID } from '../lib/ids.js';

const TEST_DB = 'shopping_copilot_test';
const DEV_URL = process.env.DATABASE_URL ?? '';

/** Reachable only when DATABASE_URL is set AND Postgres actually accepts connections. */
async function postgresReachable(): Promise<boolean> {
  if (!DEV_URL) return false;
  const client = new Client({ connectionString: DEV_URL, connectionTimeoutMillis: 2000 });
  try {
    await client.connect();
    await client.end();
    return true;
  } catch {
    return false;
  }
}

if (!(await postgresReachable())) {
  throw new Error(
    'Postgres is unreachable. Storage contract tests never skip — start the database with `docker compose up -d`.',
  );
}

function testDbUrl(): string {
  const url = new URL(DEV_URL);
  url.pathname = `/${TEST_DB}`;
  return url.toString();
}

async function ensureTestDatabase(): Promise<void> {
  // Connect to the dev database to create the test database if it's missing.
  const admin = new Client({ connectionString: DEV_URL });
  await admin.connect();
  try {
    const { rowCount } = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [TEST_DB]);
    if (!rowCount) await admin.query(`CREATE DATABASE ${TEST_DB}`);
  } finally {
    await admin.end();
  }
}

function textContent(text: string): MastraMessageContentV2 {
  return { format: 2, parts: [{ type: 'text' as const, text }] };
}

describe('conversation-service against Postgres', () => {
  let memory: Memory;
  let storage: PostgresStore;
  let store: ThreadStore;
  const createdThreadIds: string[] = [];

  beforeAll(async () => {
    await ensureTestDatabase();
    storage = new PostgresStore({ id: 'pg-test-storage', connectionString: testDbUrl() });
    memory = new Memory({ storage, options: { lastMessages: 20, semanticRecall: false } });
    store = memory as unknown as ThreadStore;
  }, 30_000);

  afterEach(async () => {
    for (const id of createdThreadIds.splice(0)) {
      await memory.deleteThread(id).catch(() => {});
    }
  });

  afterAll(async () => {
    await (storage as unknown as { close?: () => Promise<void> }).close?.();
  });

  async function newThread(title: string): Promise<string> {
    const thread = await memory.createThread({ resourceId: RESOURCE_ID, title });
    createdThreadIds.push(thread.id);
    return thread.id;
  }

  async function addMessage(threadId: string, text: string): Promise<void> {
    await memory.saveMessages({
      messages: [
        {
          id: `${threadId}-${Date.now()}-${Math.random()}`,
          role: 'user',
          content: textContent(text),
          threadId,
          resourceId: RESOURCE_ID,
          createdAt: new Date(),
          type: 'text',
        },
      ],
    });
  }

  /** Save an assistant message carrying a completed showProducts tool call. */
  async function addShowProductsMessage(
    threadId: string,
    output: { title: string; products: Array<Record<string, unknown>> },
  ): Promise<void> {
    // Format-2 tool-invocation part (verified against MastraToolInvocationPart in
    // @mastra/core): a completed call is state 'result' with toolName + args + result.
    const content: MastraMessageContentV2 = {
      format: 2,
      parts: [
        { type: 'step-start' },
        {
          type: 'tool-invocation',
          toolInvocation: {
            state: 'result',
            step: 0,
            toolCallId: 'call-1',
            toolName: 'showProducts',
            args: output,
            result: output,
          },
        },
        { type: 'text', text: 'Here are some picks.' },
      ],
    } as MastraMessageContentV2;

    await memory.saveMessages({
      messages: [
        {
          id: `${threadId}-${Date.now()}-${Math.random()}`,
          role: 'assistant',
          content,
          threadId,
          resourceId: RESOURCE_ID,
          createdAt: new Date(),
          type: 'text',
        },
      ],
    });
  }

  it('excludes threads with zero messages from the list', async () => {
    const empty = await newThread('Empty');
    const messaged = await newThread('Has message');
    await addMessage(messaged, 'hello');

    const ids = (await listNonEmptyConversations(store)).map((c) => c.id);
    expect(ids).toContain(messaged);
    expect(ids).not.toContain(empty);
  });

  it('orders conversations by updatedAt DESC', async () => {
    const first = await newThread('First');
    await addMessage(first, 'hi');
    await new Promise((r) => setTimeout(r, 10));
    const second = await newThread('Second');
    await addMessage(second, 'hi');

    const ids = (await listNonEmptyConversations(store)).map((c) => c.id);
    expect(ids.indexOf(second)).toBeLessThan(ids.indexOf(first));
  });

  it('returns stored messages for an existing thread and [] for a missing one', async () => {
    const thread = await newThread('Has message');
    await addMessage(thread, 'show me sunglasses');

    expect((await getConversationMessages(store, thread)).length).toBeGreaterThan(0);
    expect(await getConversationMessages(store, 'no-such-thread')).toEqual([]);
  });

  it('round-trips a showProducts tool part through save → recall → AI SDK v5', async () => {
    const thread = await newThread('Has products');
    const products = [
      {
        id: 11,
        title: 'Aviator Sunglasses',
        description: 'Classic aviators',
        price: 89.99,
        thumbnail: 'https://cdn.example/11.png',
        rating: 4.5,
        category: 'sunglasses',
        discountPercentage: 10,
      },
      {
        id: 22,
        title: 'Round Sunglasses',
        description: 'Retro round frames',
        price: 59.99,
        thumbnail: 'https://cdn.example/22.png',
        rating: 4.1,
        category: 'sunglasses',
      },
    ];
    await addShowProductsMessage(thread, { title: 'Sunglasses for summer', products });

    const messages = await getConversationMessages(store, thread);
    const assistant = messages.find((m) => m.role === 'assistant');
    expect(assistant).toBeDefined();

    // The web UI renders product cards off an AI SDK v5 tool part named
    // `tool-${toolName}` with state 'output-available' and an `output` payload.
    const toolPart = assistant!.parts.find(
      (p): p is typeof p & { output: { title: string; products: Array<{ id: number }> } } =>
        (p as { type: string }).type === 'tool-showProducts',
    );
    expect(toolPart).toBeDefined();
    expect((toolPart as { state: string }).state).toBe('output-available');
    expect(toolPart!.output.title).toBe('Sunglasses for summer');
    expect(toolPart!.output.products.map((p) => p.id)).toEqual([11, 22]);
    // Optional discountPercentage survives where present and stays absent otherwise.
    expect(toolPart!.output.products[0]).toMatchObject({ discountPercentage: 10 });
    expect(toolPart!.output.products[1]).not.toHaveProperty('discountPercentage');
  });

  it('deleteConversation removes the thread and reports prior existence', async () => {
    const thread = await newThread('To delete');
    await addMessage(thread, 'hi');

    expect(await deleteConversation(store, thread)).toBe(true);
    expect(await store.getThreadById({ threadId: thread })).toBeNull();
    expect(await deleteConversation(store, thread)).toBe(false);
  });
});
