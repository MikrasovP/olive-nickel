import { describe, it, expect, beforeEach } from 'vitest';
import {
  listNonEmptyConversations,
  formatThread,
  getConversationMessages,
  deleteConversation,
} from '../services/conversation-service.js';
import { createFakeThreadStore, type FakeThreadStore } from './fixtures/thread-store.js';
import { RESOURCE_ID } from '../lib/ids.js';

let store: FakeThreadStore;

beforeEach(() => {
  store = createFakeThreadStore();
});

describe('listNonEmptyConversations (excludes empty threads)', () => {
  it('returns an empty list when no threads exist', async () => {
    expect(await listNonEmptyConversations(store)).toEqual([]);
  });

  it('excludes a thread with zero stored messages', async () => {
    await store.createThread({ threadId: 'empty', resourceId: RESOURCE_ID, title: 'New chat' });
    const conversations = await listNonEmptyConversations(store);
    expect(conversations.map((c) => c.id)).not.toContain('empty');
  });

  it('includes a thread once a message is saved to it', async () => {
    const t = await store.createThread({ resourceId: RESOURCE_ID, title: 'Sunglasses chat' });
    store.seedMessage(t.id, 'show me sunglasses');
    const conversations = await listNonEmptyConversations(store);
    expect(conversations.map((c) => c.id)).toContain(t.id);
  });

  it('returns only threads with messages when mixed threads exist', async () => {
    const empty = await store.createThread({ resourceId: RESOURCE_ID, title: 'Empty' });
    const messaged = await store.createThread({ resourceId: RESOURCE_ID, title: 'Has message' });
    store.seedMessage(messaged.id, 'hello');
    const conversations = await listNonEmptyConversations(store);
    expect(conversations.map((c) => c.id)).toContain(messaged.id);
    expect(conversations.map((c) => c.id)).not.toContain(empty.id);
  });

  it('returns threads sorted by updatedAt DESC', async () => {
    const t1 = await store.createThread({ resourceId: RESOURCE_ID, title: 'First chat' });
    store.seedMessage(t1.id, 'hi');
    await new Promise((r) => setTimeout(r, 5));
    const t2 = await store.createThread({ resourceId: RESOURCE_ID, title: 'Second chat' });
    store.seedMessage(t2.id, 'hi');

    const conversations = await listNonEmptyConversations(store);
    expect(conversations).toHaveLength(2);
    expect(conversations.map((c) => c.id)).toEqual([t2.id, t1.id]);
  });

  it('formats threads to the API contract shape', async () => {
    const t = await store.createThread({ resourceId: RESOURCE_ID, title: 'My Test Chat' });
    store.seedMessage(t.id, 'test');

    const formatted = (await listNonEmptyConversations(store)).find((c) => c.id === t.id)!;
    expect(formatted.id).toBe(t.id);
    expect(formatted.title).toBe('My Test Chat');
    expect(typeof formatted.createdAt).toBe('string');
    expect(typeof formatted.updatedAt).toBe('string');
    expect(new Date(formatted.createdAt).toISOString()).toBe(formatted.createdAt);
  });
});

describe('formatThread', () => {
  it('defaults the title to "New chat" when null/undefined', () => {
    const now = new Date();
    const formatted = formatThread({
      id: 'x',
      title: undefined,
      resourceId: RESOURCE_ID,
      createdAt: now,
      updatedAt: now,
    });
    expect(formatted.title).toBe('New chat');
  });

  it('preserves a real title and serializes dates to ISO strings', () => {
    const now = new Date();
    const formatted = formatThread({
      id: 'x',
      title: 'Show me laptops',
      resourceId: RESOURCE_ID,
      createdAt: now,
      updatedAt: now,
    });
    expect(formatted.title).toBe('Show me laptops');
    expect(formatted.createdAt).toBe(now.toISOString());
  });
});

describe('getConversationMessages', () => {
  it('returns an empty array for a thread that does not exist', async () => {
    expect(await getConversationMessages(store, 'nope')).toEqual([]);
  });

  it('returns an empty array for an existing thread with no messages', async () => {
    const t = await store.createThread({ resourceId: RESOURCE_ID, title: 'New chat' });
    expect(await getConversationMessages(store, t.id)).toEqual([]);
  });
});

describe('deleteConversation', () => {
  it('returns false when the thread does not exist', async () => {
    expect(await deleteConversation(store, 'missing')).toBe(false);
  });

  it('returns true and removes the thread when it exists', async () => {
    const t = await store.createThread({ resourceId: RESOURCE_ID, title: 'To delete' });
    expect(await deleteConversation(store, t.id)).toBe(true);
    expect(await store.getThreadById({ threadId: t.id })).toBeNull();
  });

  it('only removes the targeted thread, not others', async () => {
    const keep = await store.createThread({ resourceId: RESOURCE_ID, title: 'Keep me' });
    const drop = await store.createThread({ resourceId: RESOURCE_ID, title: 'Delete me' });
    await deleteConversation(store, drop.id);
    expect(await store.getThreadById({ threadId: keep.id })).not.toBeNull();
    expect(await store.getThreadById({ threadId: drop.id })).toBeNull();
  });
});
