import { useCallback, useEffect, useRef, useState } from 'react';

const BOTTOM_THRESHOLD_PX = 80;

interface UseStickToBottomResult<T extends HTMLElement> {
  /** Attach to the scrollable messages container. */
  scrollRef: React.RefObject<T | null>;
  /** True when the user is within ~80px of the bottom. */
  atBottom: boolean;
  /**
   * True when new content arrived while the user was scrolled up — drives the
   * "New response" pill. Cleared once the user reaches the bottom by any means.
   */
  hasNewContent: boolean;
  /** Programmatically scroll to the bottom (smooth). */
  scrollToBottom: () => void;
  /**
   * Call on every content change (new tokens). If the user was already at the
   * bottom, instantly pins there (no jitter). Otherwise flags new content so
   * the caller can show the pill — never yanks a scrolled-up user.
   */
  onContentChange: () => void;
}

/**
 * Stick-to-bottom scroll manager for a streaming message list.
 *
 * - Tracks "user is at bottom" via rAF-throttled scroll events (not heuristics
 *   on message count).
 * - While pinned, uses instant scrolling on each token to avoid jitter.
 * - When content arrives while scrolled up, does NOT scroll and raises
 *   `hasNewContent` so the caller can show a "New response" pill.
 */
export function useStickToBottom<T extends HTMLElement>(): UseStickToBottomResult<T> {
  const scrollRef = useRef<T>(null);
  const atBottomRef = useRef(true);
  const [atBottom, setAtBottom] = useState(true);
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
    if (next !== atBottomRef.current) {
      atBottomRef.current = next;
      setAtBottom(next);
    }
    // Reaching the bottom by any means clears the unseen-content flag.
    if (next) setHasNewContent(false);
  }, [isAtBottom]);

  // rAF-throttled scroll listener.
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

  // Instant pin during streaming when already at bottom; otherwise flag new content.
  const onContentChange = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (atBottomRef.current) {
      el.scrollTop = el.scrollHeight;
    } else {
      setHasNewContent(true);
    }
  }, []);

  return { scrollRef, atBottom, hasNewContent, scrollToBottom, onContentChange };
}
