import { useState } from 'react';
import { Menu } from 'lucide-react';
import { Sidebar } from './components/Sidebar';
import { ChatPane } from './components/ChatPane';
import { useConversations } from './hooks/useConversations';

export default function App() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const {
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
  } = useConversations();

  const handleSelect = (id: string) => {
    selectConversation(id);
    setSidebarOpen(false);
  };

  const handleNew = () => {
    newChat();
    setSidebarOpen(false);
  };

  const sidebar = (isOpen: boolean) => (
    <Sidebar
      conversations={conversations}
      activeId={activeId}
      onSelect={handleSelect}
      onNew={handleNew}
      onDelete={id => void removeConversation(id)}
      isOpen={isOpen}
      onClose={() => setSidebarOpen(false)}
    />
  );

  return (
    <div className="flex h-screen overflow-hidden bg-bg">
      <div className="h-full shrink-0 [@media(max-width:768px)]:hidden">{sidebar(false)}</div>

      <main className="flex h-screen min-w-0 flex-1 flex-col overflow-hidden">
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
              onFirstMessage={adoptNewThread}
              onResponseComplete={refreshConversations}
            />
          )}
        </div>
      </main>

      {sidebarOpen && (
        <>
          <div onClick={() => setSidebarOpen(false)} className="fixed inset-0 z-40 bg-black/40" />
          <div className="fixed inset-y-0 left-0 z-50">{sidebar(true)}</div>
        </>
      )}
    </div>
  );
}
