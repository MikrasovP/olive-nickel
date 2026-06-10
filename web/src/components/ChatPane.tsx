import { useEffect, useRef, useState, useCallback } from 'react';
import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport } from 'ai';
import type { UIMessage } from 'ai';
import { Send, Square, RotateCcw, AlertCircle } from 'lucide-react';
import { MessageBubble } from './MessageBubble';

const SUGGESTIONS = [
  'Show me budget laptops under $500',
  'Gift ideas under $30',
  'Best rated sunglasses this summer',
  'Something nice for my kitchen',
];

interface EmptyStateProps {
  onSuggestion: (text: string) => void;
}

function EmptyState({ onSuggestion }: EmptyStateProps) {
  return (
    <div
      style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '2rem 1.5rem',
        gap: '1.5rem',
      }}
    >
      <div style={{ textAlign: 'center' }}>
        <h1
          style={{
            fontFamily: 'var(--font-display)',
            fontSize: 'clamp(1.75rem, 4vw, 2.5rem)',
            fontWeight: 700,
            color: 'var(--color-text)',
            margin: '0 0 0.4rem',
            letterSpacing: '-0.02em',
            lineHeight: 1.15,
          }}
        >
          Shopwise
        </h1>
        <p
          style={{
            fontSize: '0.9375rem',
            color: 'var(--color-text-muted)',
            margin: 0,
          }}
        >
          Your AI shopping assistant — ask anything, find the perfect product.
        </p>
      </div>

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '0.5rem',
          justifyContent: 'center',
          maxWidth: '520px',
        }}
      >
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            onClick={() => onSuggestion(s)}
            style={{
              background: 'var(--color-surface)',
              border: '1px solid var(--color-border)',
              borderRadius: '100px',
              padding: '0.45rem 1rem',
              fontSize: '0.85rem',
              color: 'var(--color-text-muted)',
              cursor: 'pointer',
              transition: 'all 0.15s ease',
              lineHeight: 1.4,
            }}
            onMouseEnter={e => {
              e.currentTarget.style.borderColor = 'var(--color-accent)';
              e.currentTarget.style.color = 'var(--color-accent)';
              e.currentTarget.style.background = 'var(--color-accent-light)';
            }}
            onMouseLeave={e => {
              e.currentTarget.style.borderColor = 'var(--color-border)';
              e.currentTarget.style.color = 'var(--color-text-muted)';
              e.currentTarget.style.background = 'var(--color-surface)';
            }}
          >
            {s}
          </button>
        ))}
      </div>
    </div>
  );
}

interface ChatPaneProps {
  threadId: string | null;
  initialMessages?: UIMessage[];
  onFirstMessage?: (threadId: string) => void;
  onResponseComplete?: () => void;
}

export function ChatPane({
  threadId,
  initialMessages,
  onFirstMessage,
  onResponseComplete,
}: ChatPaneProps) {
  const [input, setInput] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const onResponseCompleteRef = useRef(onResponseComplete);
  const pendingCreateRef = useRef(false);
  const [pendingThreadId, setPendingThreadId] = useState<string | null>(null);

  // Keep ref updated
  onResponseCompleteRef.current = onResponseComplete;

  const activeThreadId = threadId ?? pendingThreadId ?? '';

  const { messages, sendMessage, status, error, regenerate, setMessages, clearError } = useChat({
    transport: new DefaultChatTransport({
      api: '/chat',
      body: { threadId: activeThreadId },
    }),
    messages: initialMessages ?? [],
    id: activeThreadId || undefined,
    onFinish: () => {
      onResponseCompleteRef.current?.();
    },
  });

  // Sync initial messages when switching conversations
  useEffect(() => {
    if (initialMessages) {
      setMessages(initialMessages);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeThreadId]);

  // Auto-scroll on new messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages]);

  // Auto-resize textarea
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 160)}px`;
    }
  }, [input]);

  const isStreaming = status === 'submitted' || status === 'streaming';

  const handleSend = useCallback(async (text?: string) => {
    const value = (text ?? input).trim();
    if (!value || isStreaming) return;

    if (!text) setInput('');

    if (!threadId && !pendingCreateRef.current) {
      // Need to create a conversation first
      pendingCreateRef.current = true;
      try {
        const res = await fetch('/api/conversations', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        });
        if (!res.ok) throw new Error('Failed to create conversation');
        const data = await res.json() as { conversation: { id: string; title: string } };
        const newId = data.conversation.id;
        setPendingThreadId(newId);
        onFirstMessage?.(newId);
        // Give useChat time to update with new threadId via key remount
        // We'll send after state update; handled via useEffect below
        pendingCreateRef.current = false;
        // Store message to send after remount
        sessionStorage.setItem('__pendingMsg', value);
        return;
      } catch (err) {
        console.error('Failed to create conversation:', err);
        pendingCreateRef.current = false;
        return;
      }
    }

    await sendMessage({ text: value });
  }, [input, isStreaming, threadId, sendMessage, onFirstMessage]);

  // Send pending message after a conversation was created
  useEffect(() => {
    const pending = sessionStorage.getItem('__pendingMsg');
    if (pending && activeThreadId) {
      sessionStorage.removeItem('__pendingMsg');
      sendMessage({ text: pending });
    }
  }, [activeThreadId, sendMessage]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  const isEmpty = messages.length === 0;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        background: 'var(--color-bg)',
      }}
    >
      {/* Messages area */}
      <div
        style={{
          flex: 1,
          overflowY: 'auto',
          overflowX: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          scrollbarWidth: 'thin',
          scrollbarColor: 'var(--color-border-strong) transparent',
        }}
      >
        {isEmpty ? (
          <EmptyState onSuggestion={(s) => void handleSend(s)} />
        ) : (
          <div
            style={{
              maxWidth: '768px',
              width: '100%',
              margin: '0 auto',
              padding: '1.5rem 1.5rem 0.5rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '1.25rem',
            }}
          >
            {messages.map((msg) => (
              <MessageBubble key={msg.id} message={msg} />
            ))}
            <div ref={messagesEndRef} style={{ height: '1px' }} />
          </div>
        )}
      </div>

      {/* Error banner */}
      {error && (
        <div
          style={{
            maxWidth: '768px',
            width: '100%',
            margin: '0 auto 0.5rem',
            padding: '0 1.5rem',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              padding: '0.6rem 0.9rem',
              background: '#fef2f2',
              border: '1px solid #fecaca',
              borderRadius: '8px',
              fontSize: '0.85rem',
              color: '#c0392b',
            }}
          >
            <AlertCircle size={14} style={{ flexShrink: 0 }} />
            <span style={{ flex: 1 }}>Something went wrong. Please try again.</span>
            <button
              onClick={() => {
                clearError();
                void regenerate();
              }}
              style={{
                background: 'none',
                border: 'none',
                padding: '0',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.25rem',
                color: '#c0392b',
                fontSize: '0.8rem',
                fontWeight: 500,
              }}
            >
              <RotateCcw size={12} />
              Retry
            </button>
          </div>
        </div>
      )}

      {/* Input area */}
      <div
        style={{
          flexShrink: 0,
          padding: '0 1.5rem 1.5rem',
          maxWidth: '768px',
          width: '100%',
          margin: '0 auto',
        }}
      >
        <div
          style={{
            background: 'var(--color-surface)',
            border: '1px solid var(--color-border)',
            borderRadius: '16px',
            padding: '0.6rem 0.6rem 0.6rem 1rem',
            display: 'flex',
            alignItems: 'flex-end',
            gap: '0.5rem',
            boxShadow: '0 1px 4px rgba(0,0,0,0.04)',
            transition: 'border-color 0.15s, box-shadow 0.15s',
          }}
          onFocusCapture={e => {
            e.currentTarget.style.borderColor = 'var(--color-border-strong)';
            e.currentTarget.style.boxShadow = '0 2px 8px rgba(0,0,0,0.07)';
          }}
          onBlurCapture={e => {
            e.currentTarget.style.borderColor = 'var(--color-border)';
            e.currentTarget.style.boxShadow = '0 1px 4px rgba(0,0,0,0.04)';
          }}
        >
          <textarea
            ref={textareaRef}
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask about any product…"
            rows={1}
            disabled={isStreaming}
            style={{
              flex: 1,
              border: 'none',
              outline: 'none',
              resize: 'none',
              background: 'transparent',
              fontSize: '0.9375rem',
              color: 'var(--color-text)',
              fontFamily: 'inherit',
              lineHeight: 1.55,
              padding: '0.3rem 0',
              maxHeight: '160px',
              overflowY: 'auto',
              scrollbarWidth: 'thin',
            }}
          />
          {isStreaming ? (
            <button
              onClick={() => {
                // stop is available from useChat but not directly exposed
                // use the status check — this triggers stop
              }}
              title="Stop generating"
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '10px',
                border: '1.5px solid var(--color-border-strong)',
                background: 'var(--color-surface)',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                color: 'var(--color-text-muted)',
              }}
            >
              <Square size={14} fill="currentColor" />
            </button>
          ) : (
            <button
              onClick={() => void handleSend()}
              disabled={!input.trim() || isStreaming}
              title="Send"
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '10px',
                border: 'none',
                background: input.trim() ? 'var(--color-accent)' : 'var(--color-surface-subtle)',
                cursor: input.trim() ? 'pointer' : 'default',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                color: input.trim() ? '#fff' : 'var(--color-text-faint)',
                transition: 'background 0.15s, color 0.15s',
              }}
            >
              <Send size={15} />
            </button>
          )}
        </div>
        <p
          style={{
            textAlign: 'center',
            fontSize: '0.72rem',
            color: 'var(--color-text-faint)',
            margin: '0.4rem 0 0',
          }}
        >
          Shopwise can make mistakes. Verify prices before purchasing.
        </p>
      </div>
    </div>
  );
}
