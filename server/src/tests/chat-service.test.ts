import { describe, it, expect, beforeEach } from 'vitest';
import {
  ensureThreadWithTitle,
  extractFirstUserText,
  lastUserMessageLength,
} from '../services/chat-service.js';
import { createFakeThreadStore, type FakeThreadStore } from './fixtures/thread-store.js';
import { RESOURCE_ID } from '../lib/ids.js';

const THREAD_ID = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';

function userMessage(text: string) {
  return { role: 'user', parts: [{ type: 'text', text }] };
}

let store: FakeThreadStore;

beforeEach(() => {
  store = createFakeThreadStore();
});

describe('ensureThreadWithTitle', () => {
  it('creates the thread when it is missing', async () => {
    await ensureThreadWithTitle({ store, threadId: THREAD_ID, messages: [userMessage('hi')] });
    const thread = await store.getThreadById({ threadId: THREAD_ID });
    expect(thread).not.toBeNull();
    expect(thread!.id).toBe(THREAD_ID);
  });

  it('sets the title from the first user message text', async () => {
    await ensureThreadWithTitle({
      store,
      threadId: THREAD_ID,
      messages: [userMessage('show me laptops')],
    });
    const thread = await store.getThreadById({ threadId: THREAD_ID });
    expect(thread!.title).toBe('show me laptops');
  });

  it('truncates the title to 60 characters', async () => {
    const long = 'x'.repeat(100);
    await ensureThreadWithTitle({ store, threadId: THREAD_ID, messages: [userMessage(long)] });
    const thread = await store.getThreadById({ threadId: THREAD_ID });
    expect(thread!.title).toBe('x'.repeat(60));
    expect(thread!.title!.length).toBe(60);
  });

  it('does not overwrite an existing non-default title', async () => {
    await store.createThread({ threadId: THREAD_ID, resourceId: RESOURCE_ID, title: 'Original' });
    await ensureThreadWithTitle({
      store,
      threadId: THREAD_ID,
      messages: [userMessage('new message')],
    });
    const thread = await store.getThreadById({ threadId: THREAD_ID });
    expect(thread!.title).toBe('Original');
  });

  it('leaves the title at the default when there is no user message', async () => {
    await ensureThreadWithTitle({
      store,
      threadId: THREAD_ID,
      messages: [{ role: 'assistant', parts: [{ type: 'text', text: 'hello' }] }],
    });
    const thread = await store.getThreadById({ threadId: THREAD_ID });
    expect(thread!.title).toBe('New chat');
  });
});

describe('extractFirstUserText', () => {
  it('returns the first user text part', () => {
    expect(
      extractFirstUserText([
        { role: 'assistant', parts: [{ type: 'text', text: 'hi' }] },
        userMessage('find me a watch'),
      ]),
    ).toBe('find me a watch');
  });

  it('returns undefined when there is no user message', () => {
    expect(extractFirstUserText([{ role: 'assistant', parts: [{ type: 'text', text: 'hi' }] }])).toBeUndefined();
  });

  it('returns undefined when the user message has no parts', () => {
    expect(extractFirstUserText([{ role: 'user' }])).toBeUndefined();
  });
});

describe('lastUserMessageLength', () => {
  it('returns 0 when there are no user messages', () => {
    expect(lastUserMessageLength([{ role: 'assistant', parts: [{ type: 'text', text: 'hi' }] }])).toBe(0);
  });

  it('sums all text parts of the LAST user message', () => {
    const messages = [
      userMessage('ignored earlier message'),
      { role: 'user', parts: [{ type: 'text', text: 'ab' }, { type: 'text', text: 'cde' }] },
    ];
    expect(lastUserMessageLength(messages)).toBe(5);
  });

  it('ignores non-text parts', () => {
    const messages = [
      { role: 'user', parts: [{ type: 'text', text: 'abc' }, { type: 'image' }] },
    ];
    expect(lastUserMessageLength(messages)).toBe(3);
  });

  it('returns 0 when the last user message has no parts', () => {
    expect(lastUserMessageLength([{ role: 'user' }])).toBe(0);
  });
});
