import { useEffect, useRef, useState } from 'react';
import { Plus, Trash2, MessageSquare, X } from 'lucide-react';
import type { Conversation } from '../types';
import { relativeTime } from '../lib/utils';

interface SidebarProps {
  conversations: Conversation[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onNew: () => void;
  onDelete: (id: string) => void;
  isOpen: boolean;
  onClose: () => void;
}

interface ConversationItemProps {
  conversation: Conversation;
  isActive: boolean;
  onSelect: () => void;
  onDelete: () => void;
}

function ConversationItem({ conversation, isActive, onSelect, onDelete }: ConversationItemProps) {
  const [confirming, setConfirming] = useState(false);
  const rowRef = useRef<HTMLDivElement>(null);

  // Esc or click outside the row cancels the confirm state.
  useEffect(() => {
    if (!confirming) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setConfirming(false);
    };
    const onPointerDown = (e: PointerEvent) => {
      if (rowRef.current && !rowRef.current.contains(e.target as Node)) {
        setConfirming(false);
      }
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointerDown, true);
    };
  }, [confirming]);

  const rowClasses = [
    'group/item relative flex min-h-[44px] items-center rounded-lg border px-3 py-2 transition-colors duration-150',
    confirming
      ? 'border-[#fecaca] bg-[#fef2f2]'
      : isActive
        ? 'border-accent/20 bg-accent-light'
        : 'cursor-pointer border-transparent hover:bg-surface-subtle',
  ].join(' ');

  // ── Confirm state: row content morphs in place (no overlap) ────────────────
  if (confirming) {
    return (
      <div ref={rowRef} className={rowClasses} data-testid="conversation-item">
        <span className="mr-1.5 flex-1 truncate text-[0.78rem] font-medium text-[#c0392b]">
          Delete this chat?
        </span>
        <div className="flex shrink-0 items-center gap-1">
          <button
            onClick={(e) => {
              e.stopPropagation();
              onDelete();
            }}
            data-testid="confirm-delete"
            className="rounded border border-[#fecaca] bg-white px-1.5 py-0.5 text-[0.72rem] font-semibold leading-snug text-[#c0392b] hover:bg-[#fee2e2]"
          >
            Delete
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              setConfirming(false);
            }}
            data-testid="cancel-delete"
            className="rounded border border-border bg-surface px-1.5 py-0.5 text-[0.72rem] leading-snug text-muted hover:bg-surface-subtle"
          >
            Cancel
          </button>
        </div>
      </div>
    );
  }

  // ── Normal state ───────────────────────────────────────────────────────────
  return (
    <div
      ref={rowRef}
      onClick={onSelect}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => e.key === 'Enter' && onSelect()}
      className={`${rowClasses} select-none`}
      data-testid="conversation-item"
    >
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-start gap-1.5">
          <MessageSquare
            size={13}
            className={`mt-px shrink-0 ${isActive ? 'text-accent' : 'text-faint'}`}
          />
          <span
            className={`line-clamp-1 flex-1 text-[0.85rem] leading-snug ${
              isActive ? 'font-medium text-accent' : 'text-text'
            }`}
          >
            {conversation.title}
          </span>
        </div>
        <span className="mt-px pl-[1.45rem] text-[0.7rem] text-faint">
          {relativeTime(conversation.updatedAt)}
        </span>
      </div>

      {/* Trash icon — appears on row hover, doesn't overlap the title */}
      <button
        onClick={(e) => {
          e.stopPropagation();
          setConfirming(true);
        }}
        aria-label="Delete conversation"
        data-testid="delete-trigger"
        className="ml-1 flex shrink-0 rounded p-1 text-faint opacity-0 transition-[color,opacity] duration-100
                   hover:text-[#c0392b] focus-visible:opacity-100 group-hover/item:opacity-100
                   [@media(hover:none)]:opacity-100"
      >
        <Trash2 size={13} />
      </button>
    </div>
  );
}

export function Sidebar({
  conversations,
  activeId,
  onSelect,
  onNew,
  onDelete,
  onClose,
}: SidebarProps) {
  return (
    <aside className="flex h-full w-[260px] shrink-0 flex-col overflow-hidden border-r border-border bg-surface">
      {/* Header */}
      <div className="flex flex-col gap-2 border-b border-border px-3 pb-3 pt-4">
        <div className="flex items-center justify-between">
          <span className="font-display text-[1.05rem] font-bold tracking-tight text-text">
            Shopwise
          </span>
          <button
            onClick={onClose}
            aria-label="Close sidebar"
            className="hidden rounded p-1 text-muted [@media(max-width:768px)]:flex"
          >
            <X size={16} />
          </button>
        </div>

        <button
          onClick={onNew}
          className="flex w-full items-center gap-1.5 rounded-lg bg-accent px-3 py-2 text-sm font-medium text-white transition-colors duration-150 hover:bg-accent-hover"
        >
          <Plus size={15} />
          New chat
        </button>
      </div>

      {/* Conversations list */}
      <nav
        className="flex flex-1 flex-col gap-0.5 overflow-y-auto p-2"
        aria-label="Conversations"
      >
        {conversations.length === 0 ? (
          <p className="m-0 p-4 text-center text-[0.8rem] text-faint">
            No conversations yet
          </p>
        ) : (
          conversations.map((conv) => (
            <ConversationItem
              key={conv.id}
              conversation={conv}
              isActive={conv.id === activeId}
              onSelect={() => onSelect(conv.id)}
              onDelete={() => onDelete(conv.id)}
            />
          ))
        )}
      </nav>
    </aside>
  );
}
