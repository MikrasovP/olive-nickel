/**
 * Shared fixtures for the mocked UI-integration suites.
 *
 * SSE chunk shapes derive from ai@6.0.199 UIMessageChunk:
 *   start | start-step | tool-input-available | tool-output-available |
 *   finish-step | text-start | text-delta | text-end | finish
 * Each chunk serializes as `data: <JSON>\n\n`; the stream ends with `data: [DONE]\n\n`.
 *
 * Carousels render from the `showProducts` echo tool (output === input ===
 * { title, products }). Retrieval parts ('tool-searchProducts'/'tool-browseCategory')
 * only render as a post-finish fallback when a finished message has retrieval
 * products but NO showProducts part.
 */

export const CONV_ID = 'test-conv-123';

export const MOCK_CONVERSATIONS = [
  {
    id: CONV_ID,
    title: 'Show me laptops',
    createdAt: new Date('2024-01-01T10:00:00Z').toISOString(),
    updatedAt: new Date('2024-01-01T10:01:00Z').toISOString(),
  },
];

export const MOCK_PRODUCTS = [
  {
    id: 1,
    title: 'Apple MacBook Pro',
    description: 'Powerful laptop for professionals',
    price: 1299.99,
    thumbnail: 'https://dummyjson.com/icon/1.png',
    rating: 4.8,
    discountPercentage: 5.0,
    category: 'laptops',
  },
  {
    id: 2,
    title: 'Dell XPS 15',
    description: 'Premium thin and light laptop',
    price: 999.99,
    thumbnail: 'https://dummyjson.com/icon/2.png',
    rating: 4.6,
    discountPercentage: 8.0,
    category: 'laptops',
  },
  {
    id: 3,
    title: 'Lenovo ThinkPad X1',
    description: 'Business laptop with great keyboard',
    price: 849.99,
    thumbnail: 'https://dummyjson.com/icon/3.png',
    rating: 4.5,
    discountPercentage: 3.0,
    category: 'laptops',
  },
];

const TOOL_CALL_ID = 'tc-laptops-001';
const SHOW_CALL_ID = 'tc-show-001';
const TEXT_ID = 'txt-001';

// Title the showProducts (echo) tool curates — distinct from any filter-derived
// header so tests can prove the curated agent title (not a category badge) wins.
export const CURATED_TITLE = 'Top Laptop Picks';

export const TOOL_OUTPUT = {
  products: MOCK_PRODUCTS,
  totalAvailable: 3,
  appliedFilters: { category: 'laptops' },
};

// showProducts output === input: { title, products }. Same trimmed product shape.
export const SHOW_OUTPUT = {
  title: CURATED_TITLE,
  products: MOCK_PRODUCTS,
};

/** Stored UIMessage array that /api/conversations/:id/messages returns. */
export const STORED_MESSAGES = [
  {
    id: 'msg-user-1',
    role: 'user',
    parts: [{ type: 'text', text: 'show me laptops' }],
  },
  {
    id: 'msg-assistant-1',
    role: 'assistant',
    parts: [
      {
        type: 'tool-browseCategory',
        toolCallId: TOOL_CALL_ID,
        state: 'output-available',
        input: { category: 'laptops' },
        output: TOOL_OUTPUT,
      },
      {
        type: 'tool-showProducts',
        toolCallId: SHOW_CALL_ID,
        state: 'output-available',
        input: SHOW_OUTPUT,
        output: SHOW_OUTPUT,
      },
      {
        type: 'text',
        text: 'Here are some laptops from our catalog. The MacBook Pro stands out for performance.',
        state: 'done',
      },
    ],
  },
];

/** A long stored conversation so the messages container actually scrolls. */
export function buildLongStoredMessages() {
  const msgs: unknown[] = [];
  for (let i = 0; i < 12; i++) {
    msgs.push({
      id: `long-user-${i}`,
      role: 'user',
      parts: [{ type: 'text', text: `Question number ${i} about a product I might want to buy.` }],
    });
    msgs.push({
      id: `long-assistant-${i}`,
      role: 'assistant',
      parts: [
        {
          type: 'text',
          text:
            `This is answer number ${i}. ` +
            'It is intentionally verbose so that the message list grows tall enough ' +
            'to require scrolling. We repeat some filler text here to take up vertical ' +
            'space across many lines so the container overflows its viewport height. ' +
            'More filler. And more. And yet more padding for height.',
          state: 'done',
        },
      ],
    });
  }
  return msgs;
}

function encodeStream(chunks: unknown[]): string {
  return chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join('') + 'data: [DONE]\n\n';
}

/** Retrieval part + curated showProducts part + text. The carousel renders from showProducts. */
export function buildSSEBody(): string {
  return encodeStream([
    { type: 'start', messageId: 'msg-new-1' },
    { type: 'start-step' },
    {
      type: 'tool-input-available',
      toolCallId: TOOL_CALL_ID,
      toolName: 'browseCategory',
      input: { category: 'laptops' },
    },
    { type: 'tool-output-available', toolCallId: TOOL_CALL_ID, output: TOOL_OUTPUT },
    { type: 'finish-step' },
    { type: 'start-step' },
    {
      type: 'tool-input-available',
      toolCallId: SHOW_CALL_ID,
      toolName: 'showProducts',
      input: SHOW_OUTPUT,
    },
    { type: 'tool-output-available', toolCallId: SHOW_CALL_ID, output: SHOW_OUTPUT },
    { type: 'finish-step' },
    { type: 'start-step' },
    { type: 'text-start', id: TEXT_ID },
    {
      type: 'text-delta',
      id: TEXT_ID,
      delta: 'Here are some great laptops. The MacBook Pro is a top pick.',
    },
    { type: 'text-end', id: TEXT_ID },
    { type: 'finish-step' },
    { type: 'finish', finishReason: 'stop' },
  ]);
}

/**
 * A retrieval-ONLY stream (no showProducts part) — exercises the fallback: the
 * model "forgot to curate", so the retrieval carousel renders after finish.
 */
export function buildRetrievalOnlySSEBody(): string {
  return encodeStream([
    { type: 'start', messageId: 'msg-fallback-1' },
    { type: 'start-step' },
    {
      type: 'tool-input-available',
      toolCallId: TOOL_CALL_ID,
      toolName: 'browseCategory',
      input: { category: 'laptops' },
    },
    {
      type: 'tool-output-available',
      toolCallId: TOOL_CALL_ID,
      output: { ...TOOL_OUTPUT, userNote: 'All three are in stock and ship free.' },
    },
    { type: 'finish-step' },
    { type: 'start-step' },
    { type: 'text-start', id: TEXT_ID },
    { type: 'text-delta', id: TEXT_ID, delta: 'Here are laptops from our catalog.' },
    { type: 'text-end', id: TEXT_ID },
    { type: 'finish-step' },
    { type: 'finish', finishReason: 'stop' },
  ]);
}

/** A short text-only SSE response (used by the scroll-pill test). */
export function buildTextOnlySSEBody(): string {
  return encodeStream([
    { type: 'start', messageId: 'msg-text-1' },
    { type: 'start-step' },
    { type: 'text-start', id: TEXT_ID },
    { type: 'text-delta', id: TEXT_ID, delta: 'Here is a fresh streamed reply for you to read.' },
    { type: 'text-end', id: TEXT_ID },
    { type: 'finish-step' },
    { type: 'finish', finishReason: 'stop' },
  ]);
}

/**
 * Text + a `tool-suggestFollowUps` part. Distinct messageId/toolCallId/suggestions
 * per call so a first reply's chips can be told apart from the second.
 */
export function buildFollowUpsSSEBody(suggestions: string[], nonce: string): string {
  return encodeStream([
    { type: 'start', messageId: `msg-followups-${nonce}` },
    { type: 'start-step' },
    { type: 'text-start', id: `txt-${nonce}` },
    {
      type: 'text-delta',
      id: `txt-${nonce}`,
      delta: 'The MacBook Pro is a strong pick for heavy work.',
    },
    { type: 'text-end', id: `txt-${nonce}` },
    { type: 'tool-input-start', toolCallId: `tc-followups-${nonce}`, toolName: 'suggestFollowUps' },
    {
      type: 'tool-input-available',
      toolCallId: `tc-followups-${nonce}`,
      toolName: 'suggestFollowUps',
      input: {},
    },
    { type: 'tool-output-available', toolCallId: `tc-followups-${nonce}`, output: { suggestions } },
    { type: 'finish-step' },
    { type: 'finish', finishReason: 'stop' },
  ]);
}

/**
 * The incident shape: a carousel part, then a LONG markdown response delivered
 * as MANY tiny text-delta chunks, then a suggestFollowUps part. Used to assert
 * zero pageerrors under heavy streaming.
 */
export function buildHeavySSEBody(): string {
  const longText =
    "Here's what I found for you. Below are several strong laptop options, each with " +
    'distinct trade-offs you should weigh before deciding:\n\n' +
    Array.from({ length: 7 }, (_, i) =>
      `- **Option ${i + 1}** — a detailed paragraph describing battery life, ` +
      'performance, build quality, display brightness, ports, and overall value so ' +
      'this single bullet spans many tokens when streamed character by character.',
    ).join('\n') +
    '\n\nLet me know which direction appeals and I can narrow it down further.';

  const chunks: unknown[] = [
    { type: 'start', messageId: 'msg-heavy-1' },
    { type: 'start-step' },
    {
      type: 'tool-input-available',
      toolCallId: 'tc-heavy-retrieval',
      toolName: 'browseCategory',
      input: { category: 'laptops' },
    },
    { type: 'tool-output-available', toolCallId: 'tc-heavy-retrieval', output: TOOL_OUTPUT },
    { type: 'finish-step' },
    { type: 'start-step' },
    {
      type: 'tool-input-available',
      toolCallId: 'tc-heavy-show',
      toolName: 'showProducts',
      input: SHOW_OUTPUT,
    },
    { type: 'tool-output-available', toolCallId: 'tc-heavy-show', output: SHOW_OUTPUT },
    { type: 'finish-step' },
    { type: 'start-step' },
    { type: 'text-start', id: TEXT_ID },
  ];
  // Hundreds of single-character text-delta chunks.
  for (const ch of longText) {
    chunks.push({ type: 'text-delta', id: TEXT_ID, delta: ch });
  }
  chunks.push(
    { type: 'text-end', id: TEXT_ID },
    { type: 'finish-step' },
    { type: 'start-step' },
    {
      type: 'tool-input-available',
      toolCallId: 'tc-heavy-fu',
      toolName: 'suggestFollowUps',
      input: {},
    },
    {
      type: 'tool-output-available',
      toolCallId: 'tc-heavy-fu',
      output: { suggestions: ['Show cheaper options', 'Compare battery life', 'Lightest pick?'] },
    },
    { type: 'finish-step' },
    { type: 'finish', finishReason: 'stop' },
  );
  return encodeStream(chunks);
}

/** A raw, internal (React-internals-looking) message the UI must never show verbatim. */
export const RAW_INTERNAL_ERROR =
  'Maximum update depth exceeded. This can happen when a component repeatedly calls setState inside componentWillUpdate or componentDidUpdate.';

/** A stream that delivers a mid-stream error chunk carrying RAW_INTERNAL_ERROR. */
export function buildErrorChunkSSEBody(): string {
  return encodeStream([
    { type: 'start', messageId: 'msg-err-1' },
    { type: 'start-step' },
    { type: 'text-start', id: TEXT_ID },
    { type: 'text-delta', id: TEXT_ID, delta: 'Working on it' },
    { type: 'text-end', id: TEXT_ID },
    { type: 'error', errorText: RAW_INTERNAL_ERROR },
  ]);
}
