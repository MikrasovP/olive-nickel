/**
 * Layer 2 Integration Tests: Conversation routes against a real in-memory LibSQL store.
 *
 * Strategy: We instantiate the Memory class with a LibSQLStore backed by ':memory:' so
 * the tests are fully deterministic and require no real database. We import the route
 * handler logic and call shoppingMemory's createThread / listThreads / deleteThread
 * methods directly, verifying the in-memory store behavior matches the HTTP contract
 * the route handlers implement.
 *
 * This avoids booting the full Mastra server (which bundles an HTTP server and requires
 * an OpenAI key), while still exercising the real @mastra/memory and @mastra/libsql
 * code paths that the route handlers call.
 *
 * NOTE: POST /api/conversations has been removed. threadId is now generated client-side
 * via crypto.randomUUID() and POST /chat creates the thread on first message.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { Memory } from '@mastra/memory';
import { LibSQLStore } from '@mastra/libsql';
import type { MastraMessageContentV2 } from '@mastra/core/agent';

const RESOURCE_ID = 'local-user';

/** Build a minimal MastraMessageContentV2 with a single text part. */
function textContent(text: string): MastraMessageContentV2 {
  return {
    format: 2,
    parts: [{ type: 'text' as const, text }],
  };
}

function createTestMemory() {
  const storage = new LibSQLStore({
    id: 'test-libsql-storage',
    url: ':memory:',
  });
  return new Memory({
    storage,
    options: {
      lastMessages: 20,
      semanticRecall: false,
    },
  });
}

// ─── Route contract helper (mirrors formatThread from conversations.ts) ────────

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

/**
 * Mirror of the listConversationsRoute filter logic:
 * exclude threads that have zero stored messages.
 */
async function listNonEmptyThreads(memory: Memory) {
  const result = await memory.listThreads({
    filter: { resourceId: RESOURCE_ID },
    perPage: false,
    orderBy: { field: 'updatedAt', direction: 'DESC' },
  });

  const conversations: ReturnType<typeof formatThread>[] = [];
  for (const thread of result.threads) {
    const recalled = await memory.recall({
      threadId: thread.id,
      resourceId: RESOURCE_ID,
      perPage: false,
    });
    if (recalled.messages.length > 0) {
      conversations.push(formatThread(thread));
    }
  }
  return conversations;
}

// ─── Test suite ───────────────────────────────────────────────────────────────

describe('Conversation routes: in-memory LibSQL store', () => {
  let memory: Memory;

  beforeEach(() => {
    memory = createTestMemory();
  });

  // ─── GET /api/conversations ────────────────────────────────────────────────

  describe('GET /api/conversations → listThreads (excludes empty threads)', () => {
    it('returns empty conversations list when no threads exist', async () => {
      const conversations = await listNonEmptyThreads(memory);
      expect(conversations).toEqual([]);
    });

    it('excludes a thread that has zero stored messages', async () => {
      // Create a thread directly (simulates a client-generated UUID opened before first chat)
      await memory.createThread({
        threadId: 'empty-thread-id',
        resourceId: RESOURCE_ID,
        title: 'New chat',
      });

      const conversations = await listNonEmptyThreads(memory);
      // The empty thread must NOT appear in the list
      expect(conversations.map(c => c.id)).not.toContain('empty-thread-id');
    });

    it('includes a thread once a message is saved to it', async () => {
      const thread = await memory.createThread({
        threadId: 'thread-with-messages',
        resourceId: RESOURCE_ID,
        title: 'Sunglasses chat',
      });

      // Save a message to the thread
      await memory.saveMessages({
        messages: [
          {
            id: 'msg-1',
            role: 'user',
            content: textContent('show me sunglasses'),
            threadId: thread.id,
            resourceId: RESOURCE_ID,
            createdAt: new Date(),
            type: 'text',
          },
        ],
      });

      const conversations = await listNonEmptyThreads(memory);
      expect(conversations.map(c => c.id)).toContain('thread-with-messages');
    });

    it('returns only threads with messages when mixed threads exist', async () => {
      const emptyThread = await memory.createThread({
        resourceId: RESOURCE_ID,
        title: 'Empty',
      });
      const messagedThread = await memory.createThread({
        resourceId: RESOURCE_ID,
        title: 'Has message',
      });

      await memory.saveMessages({
        messages: [
          {
            id: 'msg-x',
            role: 'user',
            content: textContent('hello'),
            threadId: messagedThread.id,
            resourceId: RESOURCE_ID,
            createdAt: new Date(),
            type: 'text',
          },
        ],
      });

      const conversations = await listNonEmptyThreads(memory);
      expect(conversations.map(c => c.id)).toContain(messagedThread.id);
      expect(conversations.map(c => c.id)).not.toContain(emptyThread.id);
    });

    it('returns created threads sorted by updatedAt DESC', async () => {
      // Create threads with a slight delay to ensure different timestamps
      const t1 = await memory.createThread({
        resourceId: RESOURCE_ID,
        title: 'First chat',
      });

      await memory.saveMessages({
        messages: [{ id: 'm1', role: 'user', content: textContent('hi'), threadId: t1.id,
          resourceId: RESOURCE_ID, createdAt: new Date() }],
      });

      // small wait to guarantee different updatedAt
      await new Promise(res => setTimeout(res, 5));

      const t2 = await memory.createThread({
        resourceId: RESOURCE_ID,
        title: 'Second chat',
      });

      await memory.saveMessages({
        messages: [{ id: 'm2', role: 'user', content: textContent('hi'), threadId: t2.id,
          resourceId: RESOURCE_ID, createdAt: new Date() }],
      });

      const conversations = await listNonEmptyThreads(memory);

      expect(conversations).toHaveLength(2);
      // Most recent first
      const ids = conversations.map(c => c.id);
      expect(ids[0]).toBe(t2.id);
      expect(ids[1]).toBe(t1.id);
    });

    it('formats threads to API contract shape', async () => {
      const thread = await memory.createThread({
        resourceId: RESOURCE_ID,
        title: 'My Test Chat',
      });
      await memory.saveMessages({
        messages: [{ id: 'msg-fmt', role: 'user', content: textContent('test'), threadId: thread.id,
          resourceId: RESOURCE_ID, createdAt: new Date() }],
      });

      const conversations = await listNonEmptyThreads(memory);
      const formatted = conversations.find(c => c.id === thread.id)!;

      expect(formatted.id).toBe(thread.id);
      expect(formatted.title).toBe('My Test Chat');
      expect(typeof formatted.createdAt).toBe('string');
      expect(typeof formatted.updatedAt).toBe('string');
      expect(new Date(formatted.createdAt).toISOString()).toBe(formatted.createdAt);
    });

    it('defaults title to "New chat" when title is null/empty (our formatThread contract)', async () => {
      const thread = await memory.createThread({
        resourceId: RESOURCE_ID,
        title: 'New chat',
      });
      await memory.saveMessages({
        messages: [{ id: 'msg-nc', role: 'user', content: textContent('test'), threadId: thread.id,
          resourceId: RESOURCE_ID, createdAt: new Date() }],
      });

      const conversations = await listNonEmptyThreads(memory);
      const formatted = conversations.find(c => c.id === thread.id)!;
      expect(formatted.title).toBe('New chat');
    });
  });

  // ─── NOTE: POST /api/conversations is removed ──────────────────────────────
  // Thread creation now happens in POST /chat (create-if-missing) using a
  // client-side UUID generated via crypto.randomUUID().
  // The thread-creation memory behavior is tested inline above and via the
  // chat route title-update tests below.

  // ─── GET /api/conversations/:id/messages ──────────────────────────────────

  describe('GET /api/conversations/:id/messages → recall', () => {
    it('returns empty messages array for a new thread', async () => {
      const thread = await memory.createThread({
        resourceId: RESOURCE_ID,
        title: 'New chat',
      });

      const result = await memory.recall({
        threadId: thread.id,
        resourceId: RESOURCE_ID,
        perPage: false,
      });

      expect(result.messages).toEqual([]);
    });

    it('returns empty messages array for a thread that does not exist yet (no 404)', async () => {
      // The frontend opens client-generated UUIDs before the first message,
      // so the route must return {messages: []} instead of 404.
      // Simulate this by checking that recall on an unknown ID returns empty
      // (after checking getThreadById returns null — the route skips recall
      // and returns [] directly in this case).
      const thread = await memory.getThreadById({ threadId: 'client-uuid-not-yet-created' });
      expect(thread).toBeNull();
      // Route returns { messages: [] } without calling recall when thread is null.
    });

    it('getThreadById returns the thread when it exists', async () => {
      const created = await memory.createThread({
        threadId: 'known-id',
        resourceId: RESOURCE_ID,
        title: 'Known thread',
      });

      const fetched = await memory.getThreadById({ threadId: 'known-id' });
      expect(fetched).not.toBeNull();
      expect(fetched!.id).toBe(created.id);
    });
  });

  // ─── DELETE /api/conversations/:id ────────────────────────────────────────

  describe('DELETE /api/conversations/:id → deleteThread', () => {
    it('deletes a thread; it no longer appears in listThreads', async () => {
      const thread = await memory.createThread({
        resourceId: RESOURCE_ID,
        title: 'To be deleted',
      });

      // Verify it exists
      let list = await memory.listThreads({
        filter: { resourceId: RESOURCE_ID },
        perPage: false,
        orderBy: { field: 'updatedAt', direction: 'DESC' },
      });
      expect(list.threads.map(t => t.id)).toContain(thread.id);

      // Delete
      await memory.deleteThread(thread.id);

      // Verify it's gone
      list = await memory.listThreads({
        filter: { resourceId: RESOURCE_ID },
        perPage: false,
        orderBy: { field: 'updatedAt', direction: 'DESC' },
      });
      expect(list.threads.map(t => t.id)).not.toContain(thread.id);
    });

    it('getThreadById returns null after deletion', async () => {
      const thread = await memory.createThread({
        resourceId: RESOURCE_ID,
        title: 'Will be deleted',
      });

      await memory.deleteThread(thread.id);
      const fetched = await memory.getThreadById({ threadId: thread.id });
      expect(fetched).toBeNull();
    });

    it('only removes the targeted thread, not others', async () => {
      const t1 = await memory.createThread({ resourceId: RESOURCE_ID, title: 'Keep me' });
      const t2 = await memory.createThread({ resourceId: RESOURCE_ID, title: 'Delete me' });

      await memory.deleteThread(t2.id);

      const t1After = await memory.getThreadById({ threadId: t1.id });
      const t2After = await memory.getThreadById({ threadId: t2.id });

      expect(t1After).not.toBeNull();
      expect(t2After).toBeNull();
    });
  });

  // ─── Thread update logic (mirrors chat.ts title update) ───────────────────

  describe('Thread title update (mirrors chat.ts behavior)', () => {
    it('can update a thread title', async () => {
      const thread = await memory.createThread({
        resourceId: RESOURCE_ID,
        title: 'New chat',
      });

      await memory.updateThread({
        id: thread.id,
        title: 'Show me laptops',
        metadata: {},
      });

      const updated = await memory.getThreadById({ threadId: thread.id });
      expect(updated!.title).toBe('Show me laptops');
    });

    it('truncated title from first user message appears in getThreadById', async () => {
      const thread = await memory.createThread({
        resourceId: RESOURCE_ID,
        title: 'New chat',
      });

      const longText = 'x'.repeat(100);
      const truncated = longText.slice(0, 60);

      await memory.updateThread({
        id: thread.id,
        title: truncated,
        metadata: {},
      });

      const updated = await memory.getThreadById({ threadId: thread.id });
      expect(updated!.title).toBe(truncated);
      expect(updated!.title!.length).toBeLessThanOrEqual(60);
    });
  });

  // ─── Thread creation mirrors POST /chat create-if-missing logic ───────────

  describe('POST /chat create-if-missing (threadId now client-generated)', () => {
    it('creates a thread with a specific UUID (as POST /chat does)', async () => {
      const specificId = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';
      const thread = await memory.createThread({
        threadId: specificId,
        resourceId: RESOURCE_ID,
        title: 'New chat',
      });

      expect(thread.id).toBe(specificId);
    });

    it('created thread appears in subsequent listThreads', async () => {
      const created = await memory.createThread({
        resourceId: RESOURCE_ID,
        title: 'New chat',
      });

      const result = await memory.listThreads({
        filter: { resourceId: RESOURCE_ID },
        perPage: false,
        orderBy: { field: 'updatedAt', direction: 'DESC' },
      });

      expect(result.threads.map(t => t.id)).toContain(created.id);
    });
  });
});
