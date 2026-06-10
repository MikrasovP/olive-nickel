import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport } from 'ai';
import type { UIMessage } from 'ai';
import { Send, Square, RotateCcw, AlertCircle, ArrowDown } from 'lucide-react';
import { MessageBubble, SubmittedLoader } from './MessageBubble';
import { useStickToBottom } from '../hooks/useStickToBottom';
import { toUserErrorMessage } from '../lib/errorDisplay';

const SUGGESTIONS = [
  'Show me budget laptops under $500',
  'Gift ideas under $30',
  'Best rated sunglasses this summer',
  'Something nice for my kitchen',
];

// ── Empty state ──────────────────────────────────────────────────────────────

interface EmptyStateProps {
  onSuggestion: (text: string) => void;
}

function EmptyState({ onSuggestion }: EmptyStateProps) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-6 px-6 py-8">
      <div className="text-center">
        <h1 className="m-0 mb-1.5 font-display text-[clamp(1.75rem,4vw,2.5rem)] font-bold leading-tight tracking-tight text-text">
          Shopwise
        </h1>
        <p className="m-0 text-[0.9375rem] text-muted">
          Your AI shopping assistant — ask anything, find the perfect product.
        </p>
      </div>

      <div className="flex max-w-[520px] flex-wrap justify-center gap-2">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            onClick={() => onSuggestion(s)}
            className="rounded-full border border-border bg-surface px-4 py-1.5 text-[0.85rem] leading-snug text-muted
                       transition-colors duration-150
                       hover:border-accent hover:bg-accent-light hover:text-accent"
          >
            {s}
          </button>
        ))}
      </div>
    </div>
  );
}

// ── Error banner (Task G) ────────────────────────────────────────────────────

interface ErrorBannerProps {
  message: string;
  onRetry: () => void;
}

function ErrorBanner({ message, onRetry }: ErrorBannerProps) {
  return (
    <div className="mx-auto mb-2 w-full max-w-[768px] px-6">
      <div className="flex items-center gap-2 rounded-lg border border-[#fecaca] bg-[#fef2f2] px-3.5 py-2.5 text-[0.85rem] text-[#c0392b]">
        <AlertCircle size={14} className="shrink-0" />
        <span className="flex-1">{message}</span>
        <button
          onClick={onRetry}
          className="flex shrink-0 items-center gap-1 text-[0.8rem] font-medium text-[#c0392b]"
        >
          <RotateCcw size={12} />
          Retry
        </button>
      </div>
    </div>
  );
}

// ── New-response pill (Task B) ───────────────────────────────────────────────

interface NewResponsePillProps {
  onClick: () => void;
}

function NewResponsePill({ onClick }: NewResponsePillProps) {
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-2 z-20 flex justify-center">
      <button
        type="button"
        onClick={onClick}
        data-testid="new-response-pill"
        className="pointer-events-auto flex items-center gap-1.5 rounded-full border border-border bg-surface py-1.5 pl-3 pr-3.5
                   text-[0.8rem] font-medium text-text shadow-[0_4px_16px_rgba(0,0,0,0.12)]
                   transition-colors hover:border-border-strong"
      >
        <span className="relative flex">
          <ArrowDown size={14} className="text-accent" />
          <span className="absolute -right-1 -top-1 h-1.5 w-1.5 rounded-full bg-accent" />
        </span>
        New response
      </button>
    </div>
  );
}

// ── Composer ─────────────────────────────────────────────────────────────────

interface ComposerProps {
  input: string;
  onInputChange: (value: string) => void;
  onSend: () => void;
  onStop: () => void;
  isStreaming: boolean;
}

function Composer({ input, onInputChange, onSend, onStop, isStreaming }: ComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (el) {
      el.style.height = 'auto';
      const next = Math.min(el.scrollHeight, 160);
      el.style.height = `${next}px`;
      // Only show the scrollbar once content exceeds the max height; otherwise
      // a permanent scrollbar appears even on a single line.
      el.style.overflowY = el.scrollHeight > 160 ? 'auto' : 'hidden';
    }
  }, [input]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      onSend();
    }
  };

  const canSend = !!input.trim() && !isStreaming;

  return (
    <div className="mx-auto w-full max-w-[768px] shrink-0 px-6 pb-6">
      <div
        className="flex items-end gap-2 rounded-2xl border border-border bg-surface py-2.5 pl-4 pr-2.5
                   shadow-[0_1px_4px_rgba(0,0,0,0.04)] transition-[border-color,box-shadow] duration-150
                   focus-within:border-border-strong focus-within:shadow-[0_2px_8px_rgba(0,0,0,0.07)]"
      >
        <textarea
          ref={textareaRef}
          value={input}
          onChange={(e) => onInputChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Ask about any product…"
          rows={1}
          disabled={isStreaming}
          className="max-h-40 flex-1 resize-none border-none bg-transparent py-1.5 text-[0.9375rem] leading-relaxed text-text outline-none
                     placeholder:text-faint"
        />
        {isStreaming ? (
          <button
            onClick={onStop}
            title="Stop generating"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border-[1.5px] border-border-strong bg-surface text-muted"
          >
            <Square size={14} fill="currentColor" />
          </button>
        ) : (
          <button
            onClick={onSend}
            disabled={!canSend}
            title="Send"
            className={[
              'flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border-none transition-colors duration-150',
              canSend
                ? 'cursor-pointer bg-accent text-white hover:bg-accent-hover'
                : 'cursor-default bg-surface-subtle text-faint',
            ].join(' ')}
          >
            <Send size={15} />
          </button>
        )}
      </div>
      <p className="mt-1.5 text-center text-[0.72rem] text-faint">
        Shopwise can make mistakes. Verify prices before purchasing.
      </p>
    </div>
  );
}

// ── ChatPane ─────────────────────────────────────────────────────────────────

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
  const onResponseCompleteRef = useRef(onResponseComplete);
  onResponseCompleteRef.current = onResponseComplete;

  const { scrollRef, hasNewContent, scrollToBottom, onContentChange } =
    useStickToBottom<HTMLDivElement>();

  // The threadId used for requests lives in a ref so the transport can read the
  // value current at send time. This lets the first message of a new
  // conversation go out immediately after the id is generated, without
  // recreating the chat instance (which would drop the in-flight stream).
  const threadIdRef = useRef<string | null>(threadId);
  useEffect(() => {
    if (threadId) threadIdRef.current = threadId;
  }, [threadId]);

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: '/chat',
        prepareSendMessagesRequest: ({ messages }) => ({
          body: { messages, threadId: threadIdRef.current ?? '' },
        }),
      }),
    [],
  );

  const { messages, sendMessage, status, error, regenerate, stop, clearError } = useChat({
    transport,
    messages: initialMessages ?? [],
    // Task 1 — defense-in-depth against the streaming update storm. Without
    // throttling, every SSE chunk (hundreds during a long markdown response) is
    // a separate React commit, and the `messages` effect below runs a
    // layout-affecting scrollTop write on each one. Batching state updates to
    // ~50ms windows collapses those hundreds of commits into a handful,
    // eliminating the per-token re-render/layout churn. Available since
    // @ai-sdk/react v3 (verified in the installed 3.0.201 types).
    experimental_throttle: 50,
    onFinish: () => {
      onResponseCompleteRef.current?.();
    },
  });

  // Pin to bottom on content change only when the user is already there.
  useEffect(() => {
    onContentChange();
  }, [messages, onContentChange]);

  const isStreaming = status === 'submitted' || status === 'streaming';

  const handleSend = useCallback(
    async (text?: string) => {
      const value = (text ?? input).trim();
      if (!value || isStreaming) return;

      if (!text) setInput('');

      if (!threadIdRef.current) {
        // First message of a new conversation: generate the id client-side,
        // surface it (URL + list refresh), then send in the same flow.
        // POST /chat creates the thread server-side from this id. No remount.
        const newId = crypto.randomUUID();
        threadIdRef.current = newId;
        onFirstMessage?.(newId);
      }

      await sendMessage({ text: value });
    },
    [input, isStreaming, sendMessage, onFirstMessage],
  );

  const isEmpty = messages.length === 0;

  // Show the pill only when NEW content arrived while the user was scrolled up.
  const showPill = !isEmpty && hasNewContent;

  // Task 2 — never surface raw internal/React error text. Only allowlisted,
  // server-classified (user-safe) messages pass through; anything else (client
  // exceptions, React internals) collapses to generic copy.
  const errorMessage = toUserErrorMessage(error?.message);

  return (
    <div className="flex h-full flex-col bg-bg">
      {/* Messages area + pill overlay */}
      <div className="relative min-h-0 flex-1">
        <div
          ref={scrollRef}
          className="flex h-full flex-col overflow-y-auto overflow-x-hidden"
        >
          {isEmpty ? (
            <EmptyState onSuggestion={(s) => void handleSend(s)} />
          ) : (
            <div className="mx-auto flex w-full max-w-[768px] flex-col gap-5 px-6 pb-2 pt-6">
              {messages.map((msg, i) => {
                const isLast = i === messages.length - 1;
                return (
                  <MessageBubble
                    key={msg.id}
                    message={msg}
                    // Follow-up chips only on the last message once streaming has
                    // settled (ready/error). Older messages keep their parts in
                    // history but never render the chips.
                    showFollowUps={isLast && !isStreaming}
                    // A message is "complete" unless it's the last one still
                    // streaming. Gates the retrieval-carousel fallback (Task 4)
                    // so it never flashes mid-stream.
                    messageComplete={!(isLast && isStreaming)}
                    onFollowUp={(text) => void handleSend(text)}
                    // Fix 3 — show the streaming dot on the last assistant
                    // message while status === 'streaming' (not 'submitted',
                    // which shows the SubmittedLoader below instead).
                    showStreamingDot={
                      isLast &&
                      msg.role === 'assistant' &&
                      status === 'streaming'
                    }
                  />
                );
              })}

              {/* Fix 3 — placeholder bubble while status === 'submitted' */}
              {status === 'submitted' && <SubmittedLoader />}

              <div className="h-px" />
            </div>
          )}
        </div>

        {showPill && <NewResponsePill onClick={scrollToBottom} />}
      </div>

      {/* Error banner (server-provided text when available) */}
      {error && (
        <ErrorBanner
          message={errorMessage}
          onRetry={() => {
            clearError();
            void regenerate();
          }}
        />
      )}

      {/* Composer */}
      <Composer
        input={input}
        onInputChange={setInput}
        onSend={() => void handleSend()}
        onStop={() => void stop()}
        isStreaming={isStreaming}
      />
    </div>
  );
}
