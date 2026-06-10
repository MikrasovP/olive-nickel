import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AlertCircle, Info, X } from 'lucide-react';

type ToastVariant = 'error' | 'info';

interface ToastInput {
  message: string;
  variant: ToastVariant;
}

interface ToastItem extends ToastInput {
  id: number;
}

interface ToastContextValue {
  showToast: (toast: ToastInput) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const AUTO_DISMISS_MS = 5000;
// Suppress identical messages fired in quick succession (e.g. retry bursts).
const DEDUPE_WINDOW_MS = 4000;

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const idRef = useRef(0);
  // Tracks the last time a given message was shown, to debounce repeats.
  const lastShownRef = useRef<Map<string, number>>(new Map());
  const timersRef = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
  }, []);

  const showToast = useCallback(
    ({ message, variant }: ToastInput) => {
      const key = `${variant}:${message}`;
      const now = Date.now();
      // Prune stale dedupe entries to prevent unbounded map growth.
      for (const [k, ts] of lastShownRef.current) {
        if (now - ts >= DEDUPE_WINDOW_MS) lastShownRef.current.delete(k);
      }
      const last = lastShownRef.current.get(key);
      if (last && now - last < DEDUPE_WINDOW_MS) {
        return; // identical toast already on screen / just shown
      }
      lastShownRef.current.set(key, now);

      const id = ++idRef.current;
      setToasts((prev) => [...prev, { id, message, variant }]);

      const timer = setTimeout(() => dismiss(id), AUTO_DISMISS_MS);
      timersRef.current.set(id, timer);
    },
    [dismiss],
  );

  const value = useMemo(() => ({ showToast }), [showToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <ToastViewport toasts={toasts} onDismiss={dismiss} />
    </ToastContext.Provider>
  );
}

function ToastViewport({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: number) => void;
}) {
  if (toasts.length === 0) return null;

  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-4 z-[100] flex flex-col items-center gap-2 px-4"
      role="region"
      aria-label="Notifications"
    >
      {toasts.map((toast) => (
        <ToastCard key={toast.id} toast={toast} onDismiss={() => onDismiss(toast.id)} />
      ))}
    </div>
  );
}

function ToastCard({ toast, onDismiss }: { toast: ToastItem; onDismiss: () => void }) {
  const isError = toast.variant === 'error';
  const Icon = isError ? AlertCircle : Info;

  return (
    <div
      role={isError ? 'alert' : 'status'}
      data-testid="toast"
      data-variant={toast.variant}
      onClick={onDismiss}
      className={[
        'animate-fade-in pointer-events-auto flex max-w-[440px] cursor-pointer items-center gap-2.5 rounded-lg border px-4 py-2.5 text-[0.85rem] shadow-[0_4px_20px_rgba(0,0,0,0.12)]',
        isError
          ? 'border-[#fecaca] bg-[#fef2f2] text-[#c0392b]'
          : 'border-border bg-surface text-text',
      ].join(' ')}
    >
      <Icon size={15} className={isError ? 'shrink-0' : 'shrink-0 text-accent'} />
      <span className="flex-1 leading-snug">{toast.message}</span>
      <button
        type="button"
        aria-label="Dismiss notification"
        onClick={(e) => {
          e.stopPropagation();
          onDismiss();
        }}
        className={`-mr-1 flex shrink-0 rounded p-0.5 transition-opacity hover:opacity-70 ${
          isError ? 'text-[#c0392b]' : 'text-muted'
        }`}
      >
        <X size={14} />
      </button>
    </div>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return ctx;
}
