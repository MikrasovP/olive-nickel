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
      // The thread exists server-side as soon as ChatPane reports it, so the
      // list can refresh immediately; the title rename lands via the
      // onResponseComplete refetch. No remount: chatKey stays untouched.
      setActiveId(newThreadId);
      setThreadIdInUrl(newThreadId);
      void loadConversations();
    },
    [loadConversations],
  );

  const handleResponseComplete = useCallback(() => {
    void loadConversations();
  }, [loadConversations]);

  if (isWidgetPreview) {
    return <WidgetPreview />;
  }

  return (
    <div
      style={{
        display: 'flex',
        height: '100vh',
        overflow: 'hidden',
        background: 'var(--color-bg)',
      }}
    >
      {/* Desktop sidebar */}
      <div
        className="sidebar-desktop"
        style={{ height: '100%', flexShrink: 0 }}
      >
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
      <main
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          minWidth: 0,
          height: '100vh',
          overflow: 'hidden',
        }}
      >
        {/* Mobile header bar */}
        <div
          className="mobile-header"
          style={{
            display: 'none',
            alignItems: 'center',
            padding: '0.75rem 1rem',
            borderBottom: '1px solid var(--color-border)',
            background: 'var(--color-surface)',
            gap: '0.75rem',
            flexShrink: 0,
          }}
        >
          <button
            onClick={() => setSidebarOpen(v => !v)}
            aria-label="Open sidebar"
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              color: 'var(--color-text-muted)',
              display: 'flex',
              padding: '4px',
            }}
          >
            <Menu size={20} />
          </button>
          <span
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: '1rem',
              fontWeight: 700,
              color: 'var(--color-text)',
            }}
          >
            Shopwise
          </span>
        </div>

        {/* Chat pane */}
        <div style={{ flex: 1, overflow: 'hidden' }}>
          {loadingMessages ? (
            <div
              style={{
                height: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <div
                className="animate-pulse-subtle"
                style={{
                  width: '28px',
                  height: '28px',
                  borderRadius: '50%',
                  background: 'var(--color-border)',
                }}
              />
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
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(0,0,0,0.4)',
              zIndex: 40,
            }}
          />
          <div
            style={{
              position: 'fixed',
              left: 0,
              top: 0,
              bottom: 0,
              zIndex: 50,
            }}
          >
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

      {/* Responsive styles */}
      <style>{`
        @media (max-width: 768px) {
          .sidebar-desktop { display: none !important; }
          .mobile-header { display: flex !important; }
        }
      `}</style>
    </div>
  );
}
