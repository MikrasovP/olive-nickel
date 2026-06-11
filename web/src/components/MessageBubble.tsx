import ReactMarkdown from 'react-markdown';
import type { Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { UIMessage } from 'ai';
import { ProductSection } from './ProductSection';
import { ProductCarousel } from './ProductCarousel';
import { FollowUpChips } from './FollowUpChips';
import { extractFollowUps } from '../lib/followUps';
import {
  isRetrievalToolPart,
  isShowProductsPart,
  hasCuratedShowProducts,
} from '../lib/messageParts';
import type { ShowProductsOutput, ToolOutput } from '../types';

interface Props {
  message: UIMessage;
  /** Chips render only on the last settled message; parts persist in history regardless. */
  showFollowUps?: boolean;
  /** True once streaming finished — gates the retrieval-carousel fallback. */
  messageComplete?: boolean;
  /** Sends a chip's text as a new user message through the normal send path. */
  onFollowUp?: (text: string) => void;
  /** Pulsing dot at the end of the content while the stream is in progress. */
  showStreamingDot?: boolean;
}

function AssistantAvatar() {
  return (
    <div
      aria-hidden="true"
      // mt-[-1px] aligns the 26px avatar center with the first prose-chat line.
      className="mt-[-1px] flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full bg-accent"
    >
      <span className="text-[11px] font-bold tracking-tight text-white">S</span>
    </div>
  );
}

/** Header (agent title + item count) for a curated `showProducts` carousel. */
function CuratedSection({ output }: { output: ShowProductsOutput }) {
  if (!output.products || output.products.length === 0) return null;
  const count = output.products.length;
  return (
    <section className="animate-fade-in mt-3" data-testid="product-section">
      <div className="mb-2 flex flex-wrap items-baseline gap-x-1.5">
        <h4 className="m-0 text-sm font-semibold text-text" data-testid="section-title">
          {output.title}
        </h4>
        <span className="text-[0.78rem] text-faint">
          · {count} {count === 1 ? 'item' : 'items'}
        </span>
      </div>
      <ProductCarousel products={output.products} />
    </section>
  );
}

const markdownComponents: Components = {
  a: ({ href, children, ...props }) => (
    <a href={href} target="_blank" rel="noopener noreferrer" {...props}>
      {children}
    </a>
  ),
};

function AssistantMarkdown({ text }: { text: string }) {
  return (
    <div className="prose-chat">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
        {text}
      </ReactMarkdown>
    </div>
  );
}

export function MessageBubble({
  message,
  showFollowUps = false,
  messageComplete = false,
  onFollowUp,
  showStreamingDot = false,
}: Props) {
  if (message.role === 'user') {
    return (
      <div className="animate-fade-in flex justify-end pb-1">
        <div className="max-w-[75%] break-words rounded-[18px_18px_4px_18px] bg-user-bubble px-4 py-2.5 text-[0.9375rem] leading-relaxed text-user-bubble-text">
          {message.parts.map((part, i) =>
            part.type === 'text' ? <span key={i}>{part.text}</span> : null,
          )}
        </div>
      </div>
    );
  }

  const hasParts = message.parts && message.parts.length > 0;
  const followUps = showFollowUps ? extractFollowUps(message.parts) : [];

  // A usable showProducts part is authoritative; retrieval parts then render
  // only as a post-finish fallback so nothing flashes mid-stream.
  const curated = hasCuratedShowProducts(message.parts);
  const allowRetrievalCarousels = messageComplete && !curated;
  // While streaming, a retrieval part shows the skeleton until a showProducts
  // part exists to take over — products are coming either way.
  const anyShowProductsPart = message.parts.some(isShowProductsPart);

  return (
    <div className="animate-fade-in flex items-start gap-2.5 pb-2">
      <AssistantAvatar />
      <div className="min-w-0 flex-1">
        {hasParts
          ? message.parts.map((part, i) => {
              if (part.type === 'text') {
                // The model occasionally emits the same sentence twice in a row.
                const prevPart = i > 0 ? message.parts[i - 1] : undefined;
                if (
                  prevPart &&
                  prevPart.type === 'text' &&
                  part.text?.trim() === prevPart.text?.trim()
                ) {
                  return null;
                }
                return part.text ? <AssistantMarkdown key={i} text={part.text} /> : null;
              }

              if (isShowProductsPart(part)) {
                if (part.state === 'input-streaming' || part.state === 'input-available') {
                  return <ProductSection key={i} state="input-streaming" />;
                }
                if (part.state !== 'output-available') return null;
                const out = part.output as ShowProductsOutput | undefined;
                if (!out || !Array.isArray(out.products) || out.products.length === 0) {
                  return null;
                }
                return <CuratedSection key={i} output={out} />;
              }

              if (isRetrievalToolPart(part)) {
                if (!messageComplete) {
                  return anyShowProductsPart ? null : (
                    <ProductSection key={i} state="input-streaming" />
                  );
                }
                if (!allowRetrievalCarousels) return null;
                return (
                  <ProductSection
                    key={i}
                    state={part.state}
                    output={
                      part.state === 'output-available'
                        ? (part.output as ToolOutput)
                        : undefined
                    }
                    errorText={part.state === 'output-error' ? part.errorText : undefined}
                  />
                );
              }

              return null;
            })
          : null}

        {followUps.length > 0 && onFollowUp && (
          <FollowUpChips suggestions={followUps} onSelect={onFollowUp} />
        )}

        {showStreamingDot && (
          <div className="mt-1.5 flex h-3 items-center">
            <span
              aria-label="Streaming…"
              data-testid="streaming-dot"
              className="inline-block h-2 w-2 rounded-full bg-accent animate-pulse-subtle"
            />
          </div>
        )}
      </div>
    </div>
  );
}

/** Placeholder bubble (avatar + 3-dot loader) shown when status === 'submitted'. */
export function SubmittedLoader() {
  return (
    <div
      className="animate-fade-in flex items-start gap-2.5 pb-2"
      data-testid="submitted-loader"
    >
      <AssistantAvatar />
      <div className="flex h-[26px] items-center gap-1 pl-0.5">
        <span className="inline-block h-2 w-2 rounded-full bg-accent animate-dot-bounce [animation-delay:0ms]" />
        <span className="inline-block h-2 w-2 rounded-full bg-accent animate-dot-bounce [animation-delay:160ms]" />
        <span className="inline-block h-2 w-2 rounded-full bg-accent animate-dot-bounce [animation-delay:320ms]" />
      </div>
    </div>
  );
}
