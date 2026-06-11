import { toAISdkV5Messages } from '@mastra/ai-sdk/ui';
import type { StorageThreadType } from '@mastra/core/memory';
import { RESOURCE_ID } from '../lib/ids.js';

/**
 * Narrow structural view of @mastra/memory's Memory — only the methods the
 * conversation/chat services call. The real Memory instance satisfies it, and
 * an in-memory fake can implement it for unit tests.
 */
export interface ThreadStore {
  listThreads(args: {
    filter?: { resourceId?: string };
    perPage?: number | false;
    orderBy?: { field?: 'createdAt' | 'updatedAt'; direction?: 'ASC' | 'DESC' };
  }): Promise<{ threads: StorageThreadType[] }>;
  recall(args: {
    threadId: string;
    resourceId?: string;
    perPage?: number | false;
  }): Promise<{ messages: unknown[] }>;
  getThreadById(args: { threadId: string }): Promise<StorageThreadType | null>;
  createThread(args: {
    threadId?: string;
    resourceId: string;
    title?: string;
    metadata?: Record<string, unknown>;
  }): Promise<StorageThreadType>;
  updateThread(args: {
    id: string;
    title: string;
    metadata: Record<string, unknown>;
  }): Promise<StorageThreadType>;
  deleteThread(threadId: string): Promise<void>;
}

export type ConversationSummary = {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
};

export function formatThread(thread: StorageThreadType): ConversationSummary {
  return {
    id: thread.id,
    title: thread.title ?? 'New chat',
    createdAt: thread.createdAt.toISOString(),
    updatedAt: thread.updatedAt.toISOString(),
  };
}

export async function listNonEmptyConversations(
  store: ThreadStore,
): Promise<ConversationSummary[]> {
  const { threads } = await store.listThreads({
    filter: { resourceId: RESOURCE_ID },
    perPage: false,
    orderBy: { field: 'updatedAt', direction: 'DESC' },
  });

  // N+1 query (one recall per thread) to exclude zero-message threads. Fine at
  // single-user/local scale; at scale, denormalise a message-count column.
  const conversations: ConversationSummary[] = [];
  for (const thread of threads) {
    const recalled = await store.recall({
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

export async function getConversationMessages(
  store: ThreadStore,
  threadId: string,
): Promise<ReturnType<typeof toAISdkV5Messages>> {
  const thread = await store.getThreadById({ threadId });
  if (!thread) return [];

  const result = await store.recall({
    threadId,
    resourceId: RESOURCE_ID,
    perPage: false,
  });
  return toAISdkV5Messages(result.messages as Parameters<typeof toAISdkV5Messages>[0]);
}

/** Deletes a thread; returns whether it existed beforehand. */
export async function deleteConversation(
  store: ThreadStore,
  threadId: string,
): Promise<boolean> {
  const thread = await store.getThreadById({ threadId });
  if (!thread) return false;
  await store.deleteThread(threadId);
  return true;
}
