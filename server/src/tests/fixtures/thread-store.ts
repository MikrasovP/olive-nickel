import { randomUUID } from 'node:crypto';
import type { StorageThreadType } from '@mastra/core/memory';
import type { ThreadStore } from '../../services/conversation-service.js';

type StoredThread = StorageThreadType;

export interface FakeThreadStore extends ThreadStore {
  /** Append a message to a thread so recall() returns a non-empty list. */
  seedMessage(threadId: string, text: string): void;
}

/**
 * Pure in-memory ThreadStore for unit tests. listThreads honors the resourceId
 * filter and updatedAt DESC ordering; seedMessage backs recall().
 */
export function createFakeThreadStore(): FakeThreadStore {
  const threads = new Map<string, StoredThread>();
  const messages = new Map<string, unknown[]>();

  const touch = (id: string): void => {
    const t = threads.get(id);
    if (t) t.updatedAt = new Date();
  };

  return {
    async createThread({ threadId, resourceId, title, metadata }) {
      const id = threadId ?? randomUUID();
      const now = new Date();
      const thread: StoredThread = {
        id,
        title,
        resourceId,
        createdAt: now,
        updatedAt: now,
        metadata,
      };
      threads.set(id, thread);
      return thread;
    },

    async getThreadById({ threadId }) {
      return threads.get(threadId) ?? null;
    },

    async listThreads({ filter, orderBy }) {
      let list = [...threads.values()];
      if (filter?.resourceId !== undefined) {
        list = list.filter((t) => t.resourceId === filter.resourceId);
      }
      if (orderBy?.field === 'updatedAt') {
        const dir = orderBy.direction === 'ASC' ? 1 : -1;
        list.sort((a, b) => (a.updatedAt.getTime() - b.updatedAt.getTime()) * dir);
      }
      return { threads: list };
    },

    async recall({ threadId }) {
      return { messages: messages.get(threadId) ?? [] };
    },

    async updateThread({ id, title, metadata }) {
      const thread = threads.get(id);
      if (!thread) throw new Error(`thread ${id} not found`);
      thread.title = title;
      thread.metadata = metadata;
      thread.updatedAt = new Date();
      return thread;
    },

    async deleteThread(threadId) {
      threads.delete(threadId);
      messages.delete(threadId);
    },

    seedMessage(threadId, text) {
      const list = messages.get(threadId) ?? [];
      list.push({ role: 'user', content: text });
      messages.set(threadId, list);
      touch(threadId);
    },
  };
}
