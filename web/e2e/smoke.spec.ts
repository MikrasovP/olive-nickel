/**
 * Layer 4 — Playwright E2E smoke test
 *
 * All network calls are stubbed via page.route() — no backend required.
 *
 * Contract notes (current backend):
 *   - POST /api/conversations is REMOVED. The frontend generates the thread id
 *     with crypto.randomUUID() at first send and POSTs /chat directly; the
 *     server creates the thread from that id. So /chat must accept whatever
 *     threadId arrives.
 *   - GET /api/conversations excludes empty threads, so a brand-new chat won't
 *     appear in the sidebar until its first response persists.
 *
 * SSE chunk shapes derive from ai@6.0.199 UIMessageChunk union type:
 *   - { type: 'start', messageId?: string }
 *   - { type: 'start-step' }
 *   - { type: 'tool-input-available', toolCallId, toolName, input }
 *   - { type: 'tool-output-available', toolCallId, output }
 *   - { type: 'finish-step' }
 *   - { type: 'text-start', id }
 *   - { type: 'text-delta', id, delta }
 *   - { type: 'text-end', id }
 *   - { type: 'finish' }
 * Each chunk is serialized as: data: <JSON>\n\n
 * Stream ends with: data: [DONE]\n\n
 *
 * Stored UIMessage tool part shape (from ai@6.0.199 updateToolPart):
 *   { type: 'tool-${toolName}', toolCallId, state: 'output-available', input, output }
 */

import { test, expect } from '@playwright/test';

// ─── Fixtures ──────────────────────────────────────────────────────────────────

const CONV_ID = 'test-conv-123';

const MOCK_CONVERSATIONS = [
  {
    id: CONV_ID,
    title: 'Show me laptops',
    createdAt: new Date('2024-01-01T10:00:00Z').toISOString(),
    updatedAt: new Date('2024-01-01T10:01:00Z').toISOString(),
  },
];

const MOCK_PRODUCTS = [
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
const TEXT_ID = 'txt-001';

const TOOL_OUTPUT = {
  products: MOCK_PRODUCTS,
  totalAvailable: 3,
  appliedFilters: { category: 'laptops' },
};

/**
 * Stored UIMessage array that /api/conversations/:id/messages returns.
 * Tool parts use type `tool-${toolName}` per the ai@6.0.199 updateToolPart.
 */
const STORED_MESSAGES = [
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
        type: 'text',
        text: 'Here are some laptops from our catalog. The MacBook Pro stands out for performance.',
        state: 'done',
      },
    ],
  },
];

/** A long stored conversation so the messages container actually scrolls. */
function buildLongStoredMessages() {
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

/**
 * SSE body DefaultChatTransport can parse.
 * Each chunk is: data: <JSON>\n\n. End with: data: [DONE]\n\n
 */
function buildSSEBody(): string {
  const chunks = [
    { type: 'start', messageId: 'msg-new-1' },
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
      output: TOOL_OUTPUT,
    },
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
  ];

  return chunks.map(c => `data: ${JSON.stringify(c)}\n\n`).join('') + 'data: [DONE]\n\n';
}

/** A short text-only SSE response (used by the scroll-pill test). */
function buildTextOnlySSEBody(): string {
  const chunks = [
    { type: 'start', messageId: 'msg-text-1' },
    { type: 'start-step' },
    { type: 'text-start', id: TEXT_ID },
    { type: 'text-delta', id: TEXT_ID, delta: 'Here is a fresh streamed reply for you to read.' },
    { type: 'text-end', id: TEXT_ID },
    { type: 'finish-step' },
    { type: 'finish', finishReason: 'stop' },
  ];
  return chunks.map(c => `data: ${JSON.stringify(c)}\n\n`).join('') + 'data: [DONE]\n\n';
}

/**
 * Text + a `tool-suggestFollowUps` part. Tool chunks follow the same AI SDK v6
 * UI-stream shapes as the existing product stubs:
 *   tool-input-start → tool-input-available → tool-output-available.
 * Each call uses a distinct messageId / toolCallId / suggestions so we can tell
 * the first reply's chips from the second.
 */
function buildFollowUpsSSEBody(suggestions: string[], nonce: string): string {
  const chunks = [
    { type: 'start', messageId: `msg-followups-${nonce}` },
    { type: 'start-step' },
    { type: 'text-start', id: `txt-${nonce}` },
    {
      type: 'text-delta',
      id: `txt-${nonce}`,
      delta: 'The MacBook Pro is a strong pick for heavy work.',
    },
    { type: 'text-end', id: `txt-${nonce}` },
    {
      type: 'tool-input-start',
      toolCallId: `tc-followups-${nonce}`,
      toolName: 'suggestFollowUps',
    },
    {
      type: 'tool-input-available',
      toolCallId: `tc-followups-${nonce}`,
      toolName: 'suggestFollowUps',
      input: {},
    },
    {
      type: 'tool-output-available',
      toolCallId: `tc-followups-${nonce}`,
      output: { suggestions },
    },
    { type: 'finish-step' },
    { type: 'finish', finishReason: 'stop' },
  ];
  return chunks.map(c => `data: ${JSON.stringify(c)}\n\n`).join('') + 'data: [DONE]\n\n';
}

// ─── Test suite ───────────────────────────────────────────────────────────────

test.describe('Shopping Copilot smoke tests', () => {
  test.beforeEach(async ({ page }) => {
    // Stub GET /api/conversations (initially empty). No POST anymore — the
    // backend removed pre-create; threads are created via POST /chat.
    await page.route('**/api/conversations', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ conversations: [] }),
        });
      } else {
        await route.continue();
      }
    });

    // Stub GET /api/conversations/:id/messages
    await page.route(`**/api/conversations/${CONV_ID}/messages`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ messages: STORED_MESSAGES }),
      });
    });

    // Stub DELETE /api/conversations/:id
    await page.route(`**/api/conversations/${CONV_ID}`, async (route) => {
      if (route.request().method() === 'DELETE') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ok: true }),
        });
      } else {
        await route.continue();
      }
    });

    // Stub POST /chat (SSE stream). Accepts ANY threadId in the body.
    await page.route('**/chat', async (route) => {
      if (route.request().method() === 'POST') {
        await route.fulfill({
          status: 200,
          headers: {
            'content-type': 'text/event-stream',
            'cache-control': 'no-cache',
            'x-vercel-ai-ui-message-stream': 'v1',
          },
          body: buildSSEBody(),
        });
      } else {
        await route.continue();
      }
    });
  });

  // ─── Test 1: Empty state with suggestion chips ─────────────────────────────

  test('shows empty state with suggestion chips on first load', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');

    await expect(page.getByRole('heading', { name: 'Shopwise' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Show me budget laptops/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Gift ideas/i })).toBeVisible();
  });

  // ─── Test 2: Clicking suggestion → skeletons → product carousel ────────────

  test('clicking suggestion chip shows products after streaming', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');

    // After the first response, GET /api/conversations starts returning the thread.
    await page.route('**/api/conversations', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ conversations: MOCK_CONVERSATIONS }),
        });
      } else {
        await route.continue();
      }
    });

    await page.getByRole('button', { name: /Show me budget laptops/i }).click();

    // The carousel cards (article.product-card) render after streaming.
    await expect(page.locator('article.product-card').first()).toBeVisible({ timeout: 15000 });
    await expect(page.locator('article.product-card')).toHaveCount(3, { timeout: 10000 });
  });

  // ─── Test 3: Type and send → carousel + group header + price visible ───────

  test('typing and sending "show me laptops" renders a titled carousel', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');

    await page.route('**/api/conversations', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ conversations: MOCK_CONVERSATIONS }),
        });
      } else {
        await route.continue();
      }
    });

    const textarea = page.getByPlaceholder('Ask about any product…');
    await textarea.fill('show me laptops');
    await page.getByTitle('Send').click();

    const cards = page.locator('article.product-card');
    await expect(cards).toHaveCount(3, { timeout: 15000 });

    // Group header derived from appliedFilters.category = 'laptops' → "Laptops".
    const sectionTitle = page.getByTestId('section-title');
    await expect(sectionTitle).toBeVisible();
    await expect(sectionTitle).toHaveText('Laptops');

    // Product titles render.
    await expect(page.getByText('Apple MacBook Pro')).toBeVisible();
    await expect(page.getByText('Dell XPS 15')).toBeVisible();
    await expect(page.getByText('Lenovo ThinkPad X1')).toBeVisible();

    // Price must be FULLY visible — no horizontal clipping on the price text.
    const price = page.getByText('$1299.99');
    await expect(price).toBeVisible();
    const noClip = await price.evaluate((el) => {
      // Price element must not be horizontally truncated.
      return el.scrollWidth <= el.clientWidth + 1;
    });
    expect(noClip).toBe(true);
  });

  // ─── Test 4: ?c= URL param → loads history from messages endpoint ──────────

  test('loading with ?c=id param renders history from messages endpoint', async ({ page }) => {
    await page.route('**/api/conversations', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ conversations: MOCK_CONVERSATIONS }),
        });
      } else {
        await route.continue();
      }
    });

    await page.goto(`/?c=${CONV_ID}`);
    await page.waitForLoadState('networkidle');

    const cards = page.locator('article.product-card');
    await expect(cards).toHaveCount(3, { timeout: 15000 });
    await expect(page.getByText('Apple MacBook Pro')).toBeVisible();
    await expect(page.getByText('Dell XPS 15')).toBeVisible();
  });

  // ─── Test 5: New chat button clears conversation ───────────────────────────

  test('clicking new chat clears the conversation', async ({ page }) => {
    await page.route('**/api/conversations', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ conversations: MOCK_CONVERSATIONS }),
        });
      } else {
        await route.continue();
      }
    });

    await page.goto(`/?c=${CONV_ID}`);
    await page.waitForLoadState('networkidle');

    await expect(page.locator('article.product-card').first()).toBeVisible({ timeout: 15000 });

    const newChatButton = page.getByRole('button', { name: 'New chat' });
    await newChatButton.first().click();

    await expect(page.getByRole('heading', { name: 'Shopwise' })).toBeVisible({ timeout: 5000 });
    await expect(page.locator('article.product-card')).toHaveCount(0);
    expect(page.url()).not.toContain('?c=');
  });

  // ─── Test 6: Scroll pill — no auto-scroll when scrolled up ─────────────────

  test('scrolled-up user sees New response pill, not an auto-scroll', async ({ page }) => {
    const longMessages = buildLongStoredMessages();

    // Long stored history so the messages container overflows.
    await page.route(`**/api/conversations/${CONV_ID}/messages`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ messages: longMessages }),
      });
    });
    await page.route('**/api/conversations', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ conversations: MOCK_CONVERSATIONS }),
        });
      } else {
        await route.continue();
      }
    });
    // Text-only stream so the new reply just appends below.
    await page.route('**/chat', async (route) => {
      if (route.request().method() === 'POST') {
        await route.fulfill({
          status: 200,
          headers: {
            'content-type': 'text/event-stream',
            'cache-control': 'no-cache',
            'x-vercel-ai-ui-message-stream': 'v1',
          },
          body: buildTextOnlySSEBody(),
        });
      } else {
        await route.continue();
      }
    });

    await page.goto(`/?c=${CONV_ID}`);
    await page.waitForLoadState('networkidle');

    // The scroll container is the only vertically-scrollable element here.
    const scroller = page.locator('div.overflow-y-auto').first();
    await expect(scroller).toBeVisible();

    // Confirm it actually overflows.
    const overflows = await scroller.evaluate((el) => el.scrollHeight - el.clientHeight > 120);
    expect(overflows).toBe(true);

    // Scroll to the top (user reading history).
    await scroller.evaluate((el) => { el.scrollTop = 0; });
    await page.waitForTimeout(100);
    const beforeTop = await scroller.evaluate((el) => el.scrollTop);

    // Pill should not be visible yet (we're scrolled up but no new content).
    await expect(page.getByTestId('new-response-pill')).toHaveCount(0);

    // Send a message while scrolled up.
    await page.getByPlaceholder('Ask about any product…').fill('another question');
    await page.getByTitle('Send').click();

    // The stubbed reply arrives. We must NOT have been yanked to the bottom.
    const pill = page.getByTestId('new-response-pill');
    await expect(pill).toBeVisible({ timeout: 10000 });

    const afterTop = await scroller.evaluate((el) => el.scrollTop);
    // Still near the top — no auto-scroll yank.
    expect(afterTop).toBeLessThan(beforeTop + 60);

    // Click the pill → scroll to bottom (smooth) → pill disappears.
    await pill.click();
    await expect(pill).toHaveCount(0, { timeout: 5000 });

    // Allow the smooth scroll to settle, then assert we're at the bottom.
    await expect
      .poll(
        async () =>
          scroller.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight <= 80),
        { timeout: 5000 },
      )
      .toBe(true);
  });

  // ─── Test 7: Delete-confirm morph flow ─────────────────────────────────────

  test('delete confirm morphs the row inline; Cancel restores, Delete removes', async ({ page }) => {
    let conversations = [...MOCK_CONVERSATIONS];

    await page.route('**/api/conversations', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ conversations }),
        });
      } else {
        await route.continue();
      }
    });
    await page.route(`**/api/conversations/${CONV_ID}`, async (route) => {
      if (route.request().method() === 'DELETE') {
        conversations = [];
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ok: true }),
        });
      } else {
        await route.continue();
      }
    });

    await page.goto('/');
    await page.waitForLoadState('networkidle');

    const row = page.getByTestId('conversation-item').first();
    await expect(row).toBeVisible();
    await expect(row).toContainText('Show me laptops');

    // Trigger delete: the row morphs into a confirm state in place.
    await row.hover();
    await row.getByTestId('delete-trigger').click();

    await expect(row.getByText('Delete this chat?')).toBeVisible();
    // Title is replaced (hidden) — no overlap.
    await expect(row).not.toContainText('Show me laptops');

    // Cancel restores the original row content.
    await row.getByTestId('cancel-delete').click();
    await expect(row).toContainText('Show me laptops');
    await expect(page.getByText('Delete this chat?')).toHaveCount(0);

    // Now confirm a real delete → row is removed.
    await row.hover();
    await row.getByTestId('delete-trigger').click();
    await page.getByTestId('confirm-delete').click();

    await expect(page.getByTestId('conversation-item')).toHaveCount(0, { timeout: 5000 });
  });

  // ─── Test 8: Backend failure surfaces a toast ──────────────────────────────

  test('backend down on load shows an error toast that auto-dismisses', async ({ page }) => {
    // Override the beforeEach stub: GET /api/conversations now fails with 502.
    await page.route('**/api/conversations', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({ status: 502, contentType: 'text/plain', body: 'Bad Gateway' });
      } else {
        await route.continue();
      }
    });

    await page.goto('/');

    const toast = page.getByTestId('toast');
    await expect(toast).toBeVisible({ timeout: 5000 });
    await expect(toast).toContainText("Couldn't load conversations — is the server running?");
    await expect(toast).toHaveAttribute('data-variant', 'error');

    // Auto-dismisses after ~5s (allow margin).
    await expect(toast).toHaveCount(0, { timeout: 8000 });
  });

  // ─── Test 10: Streaming loader visible mid-stream, gone after completion ───

  test('streaming loader shows while waiting for response and hides on completion', async ({ page }) => {
    await page.route('**/api/conversations', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ conversations: [] }),
        });
      } else {
        await route.continue();
      }
    });

    // Override /chat: delay the full response by 400ms so we can observe the
    // submitted-loader (rendered while status === 'submitted').
    await page.route('**/chat', async (route) => {
      if (route.request().method() === 'POST') {
        await new Promise((resolve) => setTimeout(resolve, 400));
        await route.fulfill({
          status: 200,
          headers: {
            'content-type': 'text/event-stream',
            'cache-control': 'no-cache',
            'x-vercel-ai-ui-message-stream': 'v1',
          },
          body: buildSSEBody(),
        });
      } else {
        await route.continue();
      }
    });

    await page.goto('/');
    await page.waitForLoadState('networkidle');

    // Send a message.
    const textarea = page.getByPlaceholder('Ask about any product…');
    await textarea.fill('show me laptops');
    await page.getByTitle('Send').click();

    // The submitted-loader (3-dot bounce) should appear while waiting for any
    // response content (status === 'submitted').
    await expect(page.getByTestId('submitted-loader')).toBeVisible({ timeout: 2000 });

    // After the stream completes, the loader must be gone.
    await expect(page.locator('article.product-card').first()).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('submitted-loader')).toHaveCount(0);
    // The streaming dot should also be gone once ready.
    await expect(page.getByTestId('streaming-dot')).toHaveCount(0);
  });

  // ─── Test 9: Follow-up suggestion chips ────────────────────────────────────

  test('follow-up chips render after streaming, send on click, and clear', async ({ page }) => {
    await page.route('**/api/conversations', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ conversations: MOCK_CONVERSATIONS }),
        });
      } else {
        await route.continue();
      }
    });

    // /chat returns text + a suggestFollowUps part. The first reply offers a
    // chip ("Compare battery life") that the second reply does NOT, so we can
    // prove the old message's chips are gone after the new reply lands.
    let chatCalls = 0;
    await page.route('**/chat', async (route) => {
      if (route.request().method() === 'POST') {
        chatCalls += 1;
        const body =
          chatCalls === 1
            ? buildFollowUpsSSEBody(
                ['Show cheaper alternatives', 'Compare battery life', 'What about gaming laptops?'],
                'a',
              )
            : buildFollowUpsSSEBody(['Tell me more', 'Show similar models'], 'b');
        await route.fulfill({
          status: 200,
          headers: {
            'content-type': 'text/event-stream',
            'cache-control': 'no-cache',
            'x-vercel-ai-ui-message-stream': 'v1',
          },
          body,
        });
      } else {
        await route.continue();
      }
    });

    await page.goto('/');
    await page.waitForLoadState('networkidle');

    // Send the first message.
    const textarea = page.getByPlaceholder('Ask about any product…');
    await textarea.fill('which laptop is best?');
    await page.getByTitle('Send').click();

    // After streaming settles, the chips render on the (last) assistant message.
    await expect(page.getByTestId('follow-up-chip')).toHaveCount(3, { timeout: 15000 });
    await expect(page.getByRole('button', { name: 'Compare battery life' })).toBeVisible();
    // Exactly one chip group — only the last message shows chips.
    await expect(page.getByTestId('follow-up-chips')).toHaveCount(1);

    // Clicking a chip sends its text as a new user message.
    await page.getByRole('button', { name: 'Compare battery life' }).click();

    // The new user bubble appears.
    await expect(page.getByText('Compare battery life').last()).toBeVisible({ timeout: 10000 });

    // The second reply's chips render…
    await expect(page.getByRole('button', { name: 'Tell me more' })).toBeVisible({
      timeout: 15000,
    });
    // …and the first message's chips are gone (it's no longer last).
    await expect(page.getByRole('button', { name: 'Compare battery life' })).toHaveCount(0);
    await expect(page.getByTestId('follow-up-chips')).toHaveCount(1);
  });
});
