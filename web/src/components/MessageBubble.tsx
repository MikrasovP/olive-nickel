import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { UIMessage } from 'ai';
import { ProductGrid } from './ProductGrid';
import type { ToolOutput } from '../types';

interface Props {
  message: UIMessage;
}

function AssistantAvatar() {
  return (
    <div
      aria-hidden="true"
      style={{
        width: '26px',
        height: '26px',
        borderRadius: '50%',
        background: 'var(--color-accent)',
        flexShrink: 0,
        marginTop: '2px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <span style={{ fontSize: '11px', color: '#fff', fontWeight: 700, letterSpacing: '-0.5px' }}>S</span>
    </div>
  );
}

type ToolPart = {
  type: string;
  state: 'input-streaming' | 'input-available' | 'output-available' | 'output-error';
  output?: unknown;
  errorText?: string;
};

function isProductToolPart(part: { type: string }): part is ToolPart {
  return part.type === 'tool-searchProducts' || part.type === 'tool-browseCategory';
}

export function MessageBubble({ message }: Props) {
  if (message.role === 'user') {
    return (
      <div
        className="animate-fade-in"
        style={{
          display: 'flex',
          justifyContent: 'flex-end',
          padding: '0 0 0.25rem',
        }}
      >
        <div
          style={{
            background: 'var(--color-user-bubble)',
            color: 'var(--color-user-bubble-text)',
            borderRadius: '18px 18px 4px 18px',
            padding: '0.65rem 1rem',
            maxWidth: '75%',
            fontSize: '0.9375rem',
            lineHeight: 1.55,
            wordBreak: 'break-word',
          }}
        >
          {message.parts.map((part, i) => {
            if (part.type === 'text') {
              return <span key={i}>{part.text}</span>;
            }
            return null;
          })}
        </div>
      </div>
    );
  }

  // Assistant message
  const hasParts = message.parts && message.parts.length > 0;

  return (
    <div
      className="animate-fade-in"
      style={{
        display: 'flex',
        gap: '0.65rem',
        padding: '0 0 0.5rem',
        alignItems: 'flex-start',
      }}
    >
      <AssistantAvatar />
      <div style={{ flex: 1, minWidth: 0 }}>
        {hasParts ? (
          message.parts.map((part, i) => {
            if (part.type === 'text') {
              return part.text ? (
                <div key={i} className="prose-chat">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>
                    {part.text}
                  </ReactMarkdown>
                </div>
              ) : null;
            }

            if (isProductToolPart(part)) {
              return (
                <ProductGrid
                  key={i}
                  state={part.state}
                  output={part.state === 'output-available' ? (part.output as ToolOutput) : undefined}
                  errorText={part.state === 'output-error' ? part.errorText : undefined}
                  toolName={part.type}
                />
              );
            }

            return null;
          })
        ) : (
          // Fallback for messages without parts (shouldn't happen with v5 but defensive)
          <div className="prose-chat">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>
              {''}
            </ReactMarkdown>
          </div>
        )}
      </div>
    </div>
  );
}
