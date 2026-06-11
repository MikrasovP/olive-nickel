import { RESOURCE_ID } from '../lib/ids.js';
import type { ThreadStore } from './conversation-service.js';

const MAX_TITLE_LEN = 60;

type ChatMessage = {
  role: string;
  parts?: Array<{ type: string; text?: string }>;
};

/** First user message's text (from its first text part), if any. */
export function extractFirstUserText(messages: ChatMessage[]): string | undefined {
  const firstUser = messages.find((m) => m.role === 'user');
  return firstUser?.parts?.find((p) => p.type === 'text')?.text;
}

/** Combined character length of all text parts in the LAST user message. */
export function lastUserMessageLength(messages: ChatMessage[]): number {
  const userMessages = messages.filter((m) => m.role === 'user');
  const last = userMessages[userMessages.length - 1];
  if (!last?.parts) return 0;
  return last.parts
    .filter((p) => p.type === 'text' && typeof p.text === 'string')
    .reduce((acc, p) => acc + (p.text?.length ?? 0), 0);
}

/**
 * Create the thread if it doesn't exist, then set its title from the first user
 * message (truncated to 60 chars) while the title is still the 'New chat' default.
 */
export async function ensureThreadWithTitle(opts: {
  store: ThreadStore;
  threadId: string;
  messages: ChatMessage[];
}): Promise<void> {
  const { store, threadId, messages } = opts;

  let thread = await store.getThreadById({ threadId });
  if (!thread) {
    thread = await store.createThread({
      threadId,
      resourceId: RESOURCE_ID,
      title: 'New chat',
    });
  }

  if (thread.title === 'New chat' || !thread.title) {
    const firstUserText = extractFirstUserText(messages);
    if (firstUserText) {
      await store.updateThread({
        id: threadId,
        title: firstUserText.slice(0, MAX_TITLE_LEN),
        metadata: (thread.metadata as Record<string, unknown>) ?? {},
      });
    }
  }
}
