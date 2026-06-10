import { useState, useEffect, useCallback } from 'react';
import type { UIMessage } from 'ai';
import { Menu } from 'lucide-react';
import { Sidebar } from './components/Sidebar';
import { ChatPane } from './components/ChatPane';
import { WidgetPreview } from './components/WidgetPreview';
import { fetchConversations, deleteConversation } from './lib/api';
import type { Conversation } from './types';

function getThreadIdFromUrl(): string | null {
  const params = new URLSearchParams(window.location.search);
  return params.get('c');
}

function setThreadIdInUrl(id: string | null) {
  const params = new URLSearchParams(window.location.search);
  if (id) {
    params.set('c', id);
  } else {
    params.delete('c');
  }
  const newUrl = `${window.location.pathname}${params.toString() ? '?' + params.toString() : ''}`;
  window.history.pushState({}, '', newUrl);
}

export default function App() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(getThreadIdFromUrl);
  const [initialMessages, setInitialMessages] = useState<UIMessage[] | undefined>(undefined);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [chatKey, setChatKey] = useState(0);

  // Dev widget preview mode
  const isWidgetPreview =
    import.meta.env.DEV &&
    new URLSearchParams(window.location.search).get('dev') === 'widget';

  const loadConversations = useCallback(async () => {
    try {
      const list = await fetchConversations();
      setConversations(list);
    } catch {
      setConversations([]);
    }
  }, []);

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  // Load stored messages for a thread the user is resuming (sidebar select
  // or URL restore). Deliberately NOT triggered when ChatPane creates a
  // thread for its first message — that flow must not unmount the chat.
  const loadThread = useCallback((id: string) => {
    setLoadingMessages(true);
    fetch(`/api/conversations/${id}/messages`)
      .then(r => {
        if (!r.ok) throw new Error('Not found');
        return r.json() as Promise<{ messages: UIMessage[] }>;
      })
      .then(data => {
        setInitialMessages(data.messages);
        setLoadingMessages(false);
      })
      .catch(() => {
        setInitialMessages([]);
        setLoadingMessages(false);
      });
  }, []);

  // Restore the conversation from the URL on first load
  useEffect(() => {
    const urlId = getThreadIdFromUrl();
    if (urlId) loadThread(urlId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSelectConversation = useCallback((id: string) => {
    setActiveId(id);
    setThreadIdInUrl(id);
    loadThread(id);
    setChatKey(k => k + 1);
    setSidebarOpen(false);
  }, [loadThread]);

  const handleNewChat = useCallback(() => {
    setActiveId(null);
    setInitialMessages(undefined);
    setThreadIdInUrl(null);
    setChatKey(k => k + 1);
    setSidebarOpen(false);
  }, []);

  const handleDelete = useCallback(
    async (id: string) => {
      try {
        await deleteConversation(id);
        setConversations(prev => prev.filter(c => c.id !== id));
        if (activeId === id) {
          handleNewChat();
        }
      } catch {
        // swallow
      }
    },
    [activeId, handleNewChat],
  );

  const handleFirstMessage = useCallback(
    (newThreadId: string) => {
      // ChatPane generated the id and is about to send its first message.
      // Reflect it in state + URL immediately so a refresh resumes the thread.
      // We deliberately do NOT refetch the list here: the backend excludes
      // empty threads, so the thread won't appear until its first response
      // persists — that refresh is handled by onResponseComplete (onFinish).
      // No remount: chatKey stays untouched.
      setActiveId(newThreadId);
      setThreadIdInUrl(newThreadId);
    },
    [],
  );

  const handleResponseComplete = useCallback(() => {
    void loadConversations();
  }, [loadConversations]);

  if (isWidgetPreview) {
    return <WidgetPreview />;
  }

  return (
    <div className="flex h-screen overflow-hidden bg-bg">
      {/* Desktop sidebar */}
      <div className="h-full shrink-0 [@media(max-width:768px)]:hidden">
        <Sidebar
          conversations={conversations}
          activeId={activeId}
          onSelect={handleSelectConversation}
          onNew={handleNewChat}
          onDelete={id => void handleDelete(id)}
          isOpen={false}
          onClose={() => undefined}
        />
      </div>

      {/* Main content */}
      <main className="flex h-screen min-w-0 flex-1 flex-col overflow-hidden">
        {/* Mobile header bar */}
        <div className="hidden shrink-0 items-center gap-3 border-b border-border bg-surface px-4 py-3 [@media(max-width:768px)]:flex">
          <button
            onClick={() => setSidebarOpen(v => !v)}
            aria-label="Open sidebar"
            className="flex p-1 text-muted"
          >
            <Menu size={20} />
          </button>
          <span className="font-display text-base font-bold text-text">Shopwise</span>
        </div>

        {/* Chat pane */}
        <div className="min-h-0 flex-1 overflow-hidden">
          {loadingMessages ? (
            <div className="flex h-full items-center justify-center">
              <div className="animate-pulse-subtle h-7 w-7 rounded-full bg-border" />
            </div>
          ) : (
            <ChatPane
              key={`chat-${chatKey}`}
              threadId={activeId}
              initialMessages={initialMessages}
              onFirstMessage={handleFirstMessage}
              onResponseComplete={handleResponseComplete}
            />
          )}
        </div>
      </main>

      {/* Mobile sidebar overlay */}
      {sidebarOpen && (
        <>
          <div
            onClick={() => setSidebarOpen(false)}
            className="fixed inset-0 z-40 bg-black/40"
          />
          <div className="fixed inset-y-0 left-0 z-50">
            <Sidebar
              conversations={conversations}
              activeId={activeId}
              onSelect={handleSelectConversation}
              onNew={handleNewChat}
              onDelete={id => void handleDelete(id)}
              isOpen={sidebarOpen}
              onClose={() => setSidebarOpen(false)}
            />
          </div>
        </>
      )}
    </div>
  );
}
