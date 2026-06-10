/**
 * Layer 4 — Playwright E2E smoke test
 *
 * All network calls are stubbed via page.route() — no backend required.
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
 * Build the stored UIMessage array that /api/conversations/:id/messages returns.
 * Tool parts use type `tool-${toolName}` per the ai@6.0.199 updateToolPart function.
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

/**
 * Build an SSE body that DefaultChatTransport can parse.
 * Each chunk is: data: <JSON>\n\n
 * End with: data: [DONE]\n\n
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

// ─── Test suite ───────────────────────────────────────────────────────────────

test.describe('Shopping Copilot smoke tests', () => {
  test.beforeEach(async ({ page }) => {
    // Stub GET /api/conversations (initially empty)
    await page.route('**/api/conversations', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ conversations: [] }),
        });
      } else if (route.request().method() === 'POST') {
        // POST /api/conversations — create a new conversation
        await route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({
            conversation: {
              id: CONV_ID,
              title: 'New chat',
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
          }),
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

    // Stub POST /chat (SSE stream)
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

    // Shopwise heading should be visible
    await expect(page.getByRole('heading', { name: 'Shopwise' })).toBeVisible();

    // Suggestion chips should be visible
    await expect(page.getByRole('button', { name: /Show me budget laptops/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Gift ideas/i })).toBeVisible();
  });

  // ─── Test 2: Clicking suggestion → skeletons → product cards ─────────────

  test('clicking suggestion chip shows products after streaming', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');

    // Update GET /api/conversations to return our conversation after first message
    await page.route('**/api/conversations', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ conversations: MOCK_CONVERSATIONS }),
        });
      } else if (route.request().method() === 'POST') {
        await route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({
            conversation: MOCK_CONVERSATIONS[0],
          }),
        });
      } else {
        await route.continue();
      }
    });

    // Click the first suggestion chip
    const suggestionBtn = page.getByRole('button', { name: /Show me budget laptops/i });
    await suggestionBtn.click();

    // Wait for at least one product card to appear (indicates streaming completed)
    await expect(page.locator('article.product-card').first()).toBeVisible({ timeout: 15000 });

    // Should show 3 product cards
    const cards = page.locator('article.product-card');
    await expect(cards).toHaveCount(3, { timeout: 10000 });
  });

  // ─── Test 3: Type and send message ────────────────────────────────────────

  test('typing and sending "show me laptops" renders 3 product cards', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');

    // Update GET /api/conversations to return our conversation
    await page.route('**/api/conversations', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ conversations: MOCK_CONVERSATIONS }),
        });
      } else if (route.request().method() === 'POST') {
        await route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({
            conversation: MOCK_CONVERSATIONS[0],
          }),
        });
      } else {
        await route.continue();
      }
    });

    // Type in the textarea
    const textarea = page.getByPlaceholder('Ask about any product…');
    await textarea.fill('show me laptops');

    // Click the send button
    await page.getByTitle('Send').click();

    // Wait for product cards to appear
    const cards = page.locator('article.product-card');
    await expect(cards).toHaveCount(3, { timeout: 15000 });

    // Verify product titles are visible
    await expect(page.getByText('Apple MacBook Pro')).toBeVisible();
    await expect(page.getByText('Dell XPS 15')).toBeVisible();
    await expect(page.getByText('Lenovo ThinkPad X1')).toBeVisible();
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

    // Navigate directly to the conversation URL
    await page.goto(`/?c=${CONV_ID}`);
    await page.waitForLoadState('networkidle');

    // Product cards should render from the stored messages
    const cards = page.locator('article.product-card');
    await expect(cards).toHaveCount(3, { timeout: 15000 });

    // Verify specific product titles from stored messages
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

    // Start with the existing conversation
    await page.goto(`/?c=${CONV_ID}`);
    await page.waitForLoadState('networkidle');

    // Wait for products to appear (so we know we're in a loaded state)
    await expect(page.locator('article.product-card').first()).toBeVisible({ timeout: 15000 });

    // Find the "New chat" button in the sidebar
    const newChatButton = page.getByRole('button', { name: 'New chat' });
    await newChatButton.first().click();

    // After clicking new chat, the empty state with suggestion chips should appear
    await expect(page.getByRole('heading', { name: 'Shopwise' })).toBeVisible({ timeout: 5000 });

    // Product cards should be gone
    await expect(page.locator('article.product-card')).toHaveCount(0);

    // URL should not have ?c= parameter
    expect(page.url()).not.toContain('?c=');
  });
});
