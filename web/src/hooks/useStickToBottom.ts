import { useCallback, useEffect, useRef, useState } from 'react';

const BOTTOM_THRESHOLD_PX = 80;

interface UseStickToBottomResult<T extends HTMLElement> {
  /** Attach to the scrollable messages container. */
  scrollRef: React.RefObject<T | null>;
  /** New content arrived while scrolled up — drives the "New response" pill. */
  hasNewContent: boolean;
  scrollToBottom: () => void;
  /** Call on every content change: pins instantly when at bottom, else flags new content. */
  onContentChange: () => void;
}

/**
 * Stick-to-bottom for a streaming list: pins while the user is at the bottom,
 * never yanks a scrolled-up user — raises `hasNewContent` instead.
 */
export function useStickToBottom<T extends HTMLElement>(): UseStickToBottomResult<T> {
  const scrollRef = useRef<T>(null);
  const atBottomRef = useRef(true);
  const [hasNewContent, setHasNewContent] = useState(false);
  const rafRef = useRef<number | null>(null);

  const isAtBottom = useCallback((el: T): boolean => {
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    return distance <= BOTTOM_THRESHOLD_PX;
  }, []);

  const updateAtBottom = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const next = isAtBottom(el);
    atBottomRef.current = next;
    // Reaching the bottom by any means clears the unseen-content flag.
    if (next) setHasNewContent(false);
  }, [isAtBottom]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onScroll = () => {
      if (rafRef.current != null) return;
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        updateAtBottom();
      });
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      el.removeEventListener('scroll', onScroll);
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
    };
  }, [updateAtBottom]);

  const scrollToBottom = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    // Optimistically clear; the scroll handler will confirm on arrival.
    setHasNewContent(false);
  }, []);

  const onContentChange = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (atBottomRef.current) {
      el.scrollTop = el.scrollHeight;
    } else {
      setHasNewContent(true);
    }
  }, []);

  return { scrollRef, hasNewContent, scrollToBottom, onContentChange };
}
