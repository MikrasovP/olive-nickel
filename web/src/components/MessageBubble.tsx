import ReactMarkdown from 'react-markdown';
import type { Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { UIMessage } from 'ai';
import { ProductSection } from './ProductSection';
import { ProductCarousel } from './ProductCarousel';
import { FollowUpChips } from './FollowUpChips';
import { extractFollowUps } from '../lib/followUps';
import type { ShowProductsOutput, ToolOutput } from '../types';

interface Props {
  message: UIMessage;
  /**
   * Follow-up chips only render on the conversation's last message once
   * streaming has settled. When false, any `tool-suggestFollowUps` part is
   * silently skipped (the part persists in history, just isn't shown).
   */
  showFollowUps?: boolean;
  /**
   * True once this message has finished streaming (i.e. it is NOT the last
   * message still being generated). Gates the retrieval-carousel fallback so
   * retrieval parts never flash mid-stream and then get swapped for the
   * curated `showProducts` carousel.
   */
  messageComplete?: boolean;
  /** Sends a chip's text as a new user message through the normal send path. */
  onFollowUp?: (text: string) => void;
  /**
   * When true, renders a small pulsing dot at the end of this message's
   * content to indicate the stream is still in progress.
   */
  showStreamingDot?: boolean;
}

function AssistantAvatar() {
  return (
    <div
      aria-hidden="true"
      /*
       * Fix 1 — vertical alignment with first text line.
       * Measured: prose-chat line-height 1.7 at 0.9375rem gives a 20px rendered
       * line box. First-line center sits 1px above the prose container top
       * (firstLineTop − proseChatTop = 2px, so firstLineCenterY = proseChatTop + 12px).
       * Avatar (26px) center must land at the same Y: avatar top = proseChatTop − 1px.
       * mt-[-1px] achieves this precisely (measured offset before: +4px, after: 0px).
       */
      className="mt-[-1px] flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full bg-accent"
    >
      <span className="text-[11px] font-bold tracking-tight text-white">S</span>
    </div>
  );
}

type ToolPart = {
  type: string;
  state: 'input-streaming' | 'input-available' | 'output-available' | 'output-error';
  output?: unknown;
  errorText?: string;
};

/** Retrieval tools that emit a `ToolOutput` (products + appliedFilters). */
function isRetrievalToolPart(part: { type: string }): part is ToolPart {
  return part.type === 'tool-searchProducts' || part.type === 'tool-browseCategory';
}

/** The curate-and-display tool (Task 4). Output === input ShowProductsOutput. */
function isShowProductsPart(part: { type: string }): part is ToolPart {
  return part.type === 'tool-showProducts';
}

/**
 * True if the message contains a `tool-showProducts` part with a usable,
 * output-available payload (≥1 product). When present, retrieval parts must NOT
 * render their own carousels — the curated set is authoritative.
 */
function hasCuratedShowProducts(parts: ReadonlyArray<{ type: string }>): boolean {
  return parts.some((p) => {
    if (!isShowProductsPart(p)) return false;
    const part = p as ToolPart;
    if (part.state !== 'output-available') return false;
    const out = part.output as ShowProductsOutput | undefined;
    return !!out && Array.isArray(out.products) && out.products.length > 0;
  });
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

/**
 * Markdown component map (Task D). Most typography is handled by `.prose-chat`
 * in index.css; links open safely in a new tab here.
 */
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

  // Assistant message — text and product sections render in part order.
  const hasParts = message.parts && message.parts.length > 0;

  // Follow-up suggestions render once, after all text/product parts, and only
  // when this is the last settled message. The `tool-suggestFollowUps` part is
  // otherwise excluded from the in-order render below.
  const followUps = showFollowUps ? extractFollowUps(message.parts) : [];

  // Task 4 — message-level curation check. If a usable `tool-showProducts` part
  // exists anywhere in this message, the curated set is authoritative and
  // retrieval parts do NOT render their own carousels. The retrieval-carousel
  // FALLBACK (graceful degradation when the model forgets to curate) only kicks
  // in once the message has finished streaming — so retrieval carousels never
  // flash mid-stream and then get swapped for the curated one.
  const curated = hasCuratedShowProducts(message.parts);
  const allowRetrievalCarousels = messageComplete && !curated;

  return (
    <div className="animate-fade-in flex items-start gap-2.5 pb-2">
      <AssistantAvatar />
      <div className="min-w-0 flex-1">
        {hasParts
          ? message.parts.map((part, i) => {
              if (part.type === 'text') {
                // Skip duplicate: if the part immediately before this one (index i-1) is
                // also a text part with the same trimmed text, skip it — the model
                // occasionally emits the same sentence twice consecutively. Only adjacent
                // identical text parts are suppressed; non-adjacent or non-identical parts
                // are always rendered.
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

              // Curated carousel from the showProducts tool. Renders as soon as
              // the part is output-available (during or after streaming).
              if (isShowProductsPart(part)) {
                if (part.state !== 'output-available') return null;
                const out = part.output as ShowProductsOutput | undefined;
                if (!out || !Array.isArray(out.products) || out.products.length === 0) {
                  return null;
                }
                return <CuratedSection key={i} output={out} />;
              }

              if (isRetrievalToolPart(part)) {
                // Retrieval parts only render as a fallback: after the message
                // finishes AND when no curated showProducts part exists. This
                // preserves parts-in-order placement while avoiding a mid-stream
                // flash that would later be swapped for the curated carousel.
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

              // tool-suggestFollowUps and any unknown part type render nothing
              // here; follow-up chips are appended once, below.
              return null;
            })
          : null}

        {followUps.length > 0 && onFollowUp && (
          <FollowUpChips suggestions={followUps} onSelect={onFollowUp} />
        )}

        {/* Fix 3 — streaming-in-progress dot at end of last message content */}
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

/**
 * Fix 3 — Placeholder bubble shown when status === 'submitted' (request sent,
 * no content yet). Renders the assistant avatar + a 3-dot bounce loader.
 */
export function SubmittedLoader() {
  return (
    <div
      className="animate-fade-in flex items-start gap-2.5 pb-2"
      data-testid="submitted-loader"
    >
      <div
        aria-hidden="true"
        className="mt-[-1px] flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full bg-accent"
      >
        <span className="text-[11px] font-bold tracking-tight text-white">S</span>
      </div>
      <div className="flex h-[26px] items-center gap-1 pl-0.5">
        <span className="inline-block h-2 w-2 rounded-full bg-accent animate-dot-bounce [animation-delay:0ms]" />
        <span className="inline-block h-2 w-2 rounded-full bg-accent animate-dot-bounce [animation-delay:160ms]" />
        <span className="inline-block h-2 w-2 rounded-full bg-accent animate-dot-bounce [animation-delay:320ms]" />
      </div>
    </div>
  );
}
