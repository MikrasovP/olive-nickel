import { useState, useEffect, useCallback, useRef } from 'react';
import type { UIMessage } from 'ai';
import { useToast } from '../components/Toast';
import { fetchConversations, deleteConversation } from '../lib/api';
import { getThreadIdFromUrl, setThreadIdInUrl } from '../lib/threadUrl';
import type { Conversation } from '../types';

/**
 * Owns the conversation list, the active thread, and its loaded messages.
 * App.tsx stays pure layout; ChatPane handles the message stream itself.
 */
export function useConversations() {
  const { showToast } = useToast();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(getThreadIdFromUrl);
  const [initialMessages, setInitialMessages] = useState<UIMessage[] | undefined>(undefined);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [chatKey, setChatKey] = useState(0);

  // Guards against StrictMode double-fetch and stale responses after a rapid
  // thread switch: only the id stored here is authoritative.
  const loadThreadIdRef = useRef<string | null>(null);

  const loadConversations = useCallback(async () => {
    try {
      const list = await fetchConversations();
      setConversations(list);
    } catch {
      setConversations([]);
      showToast({
        message: "Couldn't load conversations — is the server running?",
        variant: 'error',
      });
    }
  }, [showToast]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- async fetch, setState runs in a promise callback
    void loadConversations();
  }, [loadConversations]);

  // Resume a stored thread (sidebar select or URL restore). Not used when
  // ChatPane creates a thread for its first message — that must not remount.
  const loadThread = useCallback(
    (id: string) => {
      if (loadThreadIdRef.current === id) return;
      loadThreadIdRef.current = id;
      setLoadingMessages(true);
      fetch(`/api/conversations/${id}/messages`)
        .then(r => {
          if (!r.ok) throw new Error('Not found');
          return r.json() as Promise<{ messages: UIMessage[] }>;
        })
        .then(data => {
          if (loadThreadIdRef.current !== id) return;
          setInitialMessages(data.messages);
          setLoadingMessages(false);
        })
        .catch(() => {
          if (loadThreadIdRef.current !== id) return;
          setInitialMessages([]);
          setLoadingMessages(false);
          showToast({ message: "Couldn't load this conversation.", variant: 'error' });
        });
    },
    [showToast],
  );

  useEffect(() => {
    const urlId = getThreadIdFromUrl();
    if (urlId) loadThread(urlId);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once on mount
  }, []);

  const selectConversation = useCallback(
    (id: string) => {
      setActiveId(id);
      setThreadIdInUrl(id);
      loadThread(id);
      setChatKey(k => k + 1);
    },
    [loadThread],
  );

  const newChat = useCallback(() => {
    loadThreadIdRef.current = null;
    setActiveId(null);
    setInitialMessages(undefined);
    setThreadIdInUrl(null);
    setChatKey(k => k + 1);
  }, []);

  const removeConversation = useCallback(
    async (id: string) => {
      try {
        await deleteConversation(id);
        setConversations(prev => prev.filter(c => c.id !== id));
        if (activeId === id) newChat();
      } catch {
        showToast({ message: "Couldn't delete the conversation.", variant: 'error' });
      }
    },
    [activeId, newChat, showToast],
  );

  // ChatPane generated an id for its first message: reflect it in state + URL
  // so a refresh resumes the thread. The list refresh waits for onFinish —
  // the backend hides threads until their first message persists. No remount.
  const adoptNewThread = useCallback((newThreadId: string) => {
    setActiveId(newThreadId);
    setThreadIdInUrl(newThreadId);
  }, []);

  const refreshConversations = useCallback(() => {
    void loadConversations();
  }, [loadConversations]);

  return {
    conversations,
    activeId,
    initialMessages,
    loadingMessages,
    chatKey,
    selectConversation,
    newChat,
    removeConversation,
    adoptNewThread,
    refreshConversations,
  };
}
