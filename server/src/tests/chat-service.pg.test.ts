/**
 * Storage contract tests for the WRITE path the app actually uses: the REAL
 * `ensureThreadWithTitle` against a real Memory + PostgresStore. The browser
 * generates thread ids via crypto.randomUUID() and the server creates the thread
 * with that client-supplied id, then titles it from the first user message. Run
 * via `npm run test:integration` — Postgres is a hard requirement (no skipping).
 * Uses the dedicated `shopping_copilot_test` database; created threads are cleaned
 * up between tests.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { Memory } from '@mastra/memory';
import { PostgresStore } from '@mastra/pg';
import { ensureThreadWithTitle } from '../services/chat-service.js';
import type { ThreadStore } from '../services/conversation-service.js';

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

function userMessage(text: string) {
  return { role: 'user', parts: [{ type: 'text', text }] };
}

describe('ensureThreadWithTitle against Postgres', () => {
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

  it('creates the thread with the exact client-supplied UUID and titles it from the first message', async () => {
    const threadId = randomUUID();
    createdThreadIds.push(threadId);

    await ensureThreadWithTitle({ store, threadId, messages: [userMessage('show me laptops')] });

    const thread = await store.getThreadById({ threadId });
    expect(thread).not.toBeNull();
    expect(thread!.id).toBe(threadId);
    expect(thread!.title).toBe('show me laptops');
  });

  it('truncates the title to 60 characters', async () => {
    const threadId = randomUUID();
    createdThreadIds.push(threadId);
    const long = 'x'.repeat(100);

    await ensureThreadWithTitle({ store, threadId, messages: [userMessage(long)] });

    const thread = await store.getThreadById({ threadId });
    expect(thread!.title).toBe('x'.repeat(60));
    expect(thread!.title!.length).toBe(60);
  });

  it('does not overwrite an established title on a later call', async () => {
    const threadId = randomUUID();
    createdThreadIds.push(threadId);

    await ensureThreadWithTitle({ store, threadId, messages: [userMessage('first question')] });
    await ensureThreadWithTitle({ store, threadId, messages: [userMessage('a totally different question')] });

    const thread = await store.getThreadById({ threadId });
    expect(thread!.title).toBe('first question');
  });
});
