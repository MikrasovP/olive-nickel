import { useState } from 'react';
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

interface DeleteConfirmProps {
  onConfirm: () => void;
  onCancel: () => void;
}

function DeleteConfirm({ onConfirm, onCancel }: DeleteConfirmProps) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '0.35rem',
        position: 'absolute',
        right: '8px',
        top: '50%',
        transform: 'translateY(-50%)',
      }}
    >
      <button
        onClick={e => { e.stopPropagation(); onConfirm(); }}
        title="Confirm delete"
        style={{
          fontSize: '0.7rem',
          fontWeight: 600,
          color: '#c0392b',
          background: 'none',
          border: '1px solid #fecaca',
          borderRadius: '4px',
          padding: '2px 6px',
          cursor: 'pointer',
          lineHeight: 1.4,
        }}
      >
        Delete
      </button>
      <button
        onClick={e => { e.stopPropagation(); onCancel(); }}
        title="Cancel"
        style={{
          fontSize: '0.7rem',
          color: 'var(--color-text-muted)',
          background: 'none',
          border: '1px solid var(--color-border)',
          borderRadius: '4px',
          padding: '2px 6px',
          cursor: 'pointer',
          lineHeight: 1.4,
        }}
      >
        Cancel
      </button>
    </div>
  );
}

interface ConversationItemProps {
  conversation: Conversation;
  isActive: boolean;
  onSelect: () => void;
  onDelete: () => void;
}

function ConversationItem({ conversation, isActive, onSelect, onDelete }: ConversationItemProps) {
  const [hovered, setHovered] = useState(false);
  const [confirming, setConfirming] = useState(false);

  return (
    <div
      onClick={onSelect}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => { setHovered(false); setConfirming(false); }}
      role="button"
      tabIndex={0}
      onKeyDown={e => e.key === 'Enter' && onSelect()}
      style={{
        position: 'relative',
        display: 'flex',
        flexDirection: 'column',
        padding: '0.55rem 0.75rem',
        borderRadius: '8px',
        cursor: 'pointer',
        background: isActive ? 'var(--color-accent-light)' : hovered ? 'var(--color-surface-subtle)' : 'transparent',
        border: isActive ? '1px solid rgba(45,106,79,0.2)' : '1px solid transparent',
        transition: 'background 0.12s, border-color 0.12s',
        userSelect: 'none',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.4rem' }}>
        <MessageSquare
          size={13}
          style={{
            flexShrink: 0,
            marginTop: '1px',
            color: isActive ? 'var(--color-accent)' : 'var(--color-text-faint)',
          }}
        />
        <span
          style={{
            fontSize: '0.85rem',
            fontWeight: isActive ? 500 : 400,
            color: isActive ? 'var(--color-accent)' : 'var(--color-text)',
            lineHeight: 1.35,
            overflow: 'hidden',
            display: '-webkit-box',
            WebkitLineClamp: 1,
            WebkitBoxOrient: 'vertical',
            flex: 1,
            // Leave room for delete button when hovered
            paddingRight: hovered && !confirming ? '28px' : '0',
          }}
        >
          {conversation.title}
        </span>
      </div>
      <span
        style={{
          fontSize: '0.7rem',
          color: 'var(--color-text-faint)',
          marginTop: '0.1rem',
          paddingLeft: '1.45rem',
        }}
      >
        {relativeTime(conversation.updatedAt)}
      </span>

      {/* Trash icon */}
      {hovered && !confirming && (
        <button
          onClick={e => { e.stopPropagation(); setConfirming(true); }}
          title="Delete conversation"
          style={{
            position: 'absolute',
            right: '8px',
            top: '50%',
            transform: 'translateY(-50%)',
            background: 'none',
            border: 'none',
            padding: '4px',
            cursor: 'pointer',
            color: 'var(--color-text-faint)',
            display: 'flex',
            borderRadius: '4px',
            transition: 'color 0.1s',
          }}
          onMouseEnter={e => { e.currentTarget.style.color = '#c0392b'; }}
          onMouseLeave={e => { e.currentTarget.style.color = 'var(--color-text-faint)'; }}
        >
          <Trash2 size={13} />
        </button>
      )}

      {confirming && (
        <DeleteConfirm
          onConfirm={onDelete}
          onCancel={() => setConfirming(false)}
        />
      )}
    </div>
  );
}

export function Sidebar({
  conversations,
  activeId,
  onSelect,
  onNew,
  onDelete,
  isOpen,
  onClose,
}: SidebarProps) {
  return (
    <>
      {/* Mobile overlay */}
      {isOpen && (
        <div
          onClick={onClose}
          style={{
            display: 'none',
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.35)',
            zIndex: 40,
          }}
          className="mobile-overlay"
        />
      )}

      <aside
        style={{
          width: '260px',
          flexShrink: 0,
          background: 'var(--color-surface)',
          borderRight: '1px solid var(--color-border)',
          display: 'flex',
          flexDirection: 'column',
          height: '100%',
          overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '1rem 0.75rem 0.75rem',
            borderBottom: '1px solid var(--color-border)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.5rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: '1.05rem',
                fontWeight: 700,
                color: 'var(--color-text)',
                letterSpacing: '-0.01em',
              }}
            >
              Shopwise
            </span>
            <button
              onClick={onClose}
              className="mobile-close-btn"
              style={{
                display: 'none',
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                color: 'var(--color-text-muted)',
                padding: '4px',
                borderRadius: '4px',
              }}
            >
              <X size={16} />
            </button>
          </div>

          <button
            onClick={onNew}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.4rem',
              padding: '0.5rem 0.75rem',
              borderRadius: '8px',
              background: 'var(--color-accent)',
              color: '#fff',
              border: 'none',
              cursor: 'pointer',
              fontSize: '0.875rem',
              fontWeight: 500,
              width: '100%',
              transition: 'background 0.12s',
            }}
            onMouseEnter={e => { e.currentTarget.style.background = 'var(--color-accent-hover)'; }}
            onMouseLeave={e => { e.currentTarget.style.background = 'var(--color-accent)'; }}
          >
            <Plus size={15} />
            New chat
          </button>
        </div>

        {/* Conversations list */}
        <nav
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: '0.5rem 0.5rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.15rem',
            scrollbarWidth: 'thin',
            scrollbarColor: 'var(--color-border) transparent',
          }}
          aria-label="Conversations"
        >
          {conversations.length === 0 ? (
            <p
              style={{
                fontSize: '0.8rem',
                color: 'var(--color-text-faint)',
                textAlign: 'center',
                padding: '1rem',
                margin: 0,
              }}
            >
              No conversations yet
            </p>
          ) : (
            conversations.map(conv => (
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
    </>
  );
}
