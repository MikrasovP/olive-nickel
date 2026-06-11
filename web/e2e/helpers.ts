import type { Page } from '@playwright/test';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { CONV_ID, STORED_MESSAGES } from './fixtures';

const SSE_HEADERS = {
  'content-type': 'text/event-stream',
  'cache-control': 'no-cache',
  'x-vercel-ai-ui-message-stream': 'v1',
};

/**
 * Stub GET /api/conversations with the given list. No POST exists anymore — the
 * frontend creates threads via POST /chat — so non-GET requests pass through.
 */
export async function stubConversations(
  page: Page,
  conversations: unknown[] = [],
): Promise<void> {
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
}

/** Stub GET /api/conversations to fail with the given status (server-down cases). */
export async function stubConversationsError(page: Page, status = 502): Promise<void> {
  await page.route('**/api/conversations', async (route) => {
    if (route.request().method() === 'GET') {
      await route.fulfill({ status, contentType: 'text/plain', body: 'Bad Gateway' });
    } else {
      await route.continue();
    }
  });
}

/** Stub GET /api/conversations/:id/messages for the default CONV_ID. */
export async function stubMessages(
  page: Page,
  messages: unknown[] = STORED_MESSAGES,
): Promise<void> {
  await page.route(`**/api/conversations/${CONV_ID}/messages`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages }),
    });
  });
}

/** Stub DELETE /api/conversations/:id for CONV_ID; runs onDelete before fulfilling. */
export async function stubDelete(page: Page, onDelete?: () => void): Promise<void> {
  await page.route(`**/api/conversations/${CONV_ID}`, async (route) => {
    if (route.request().method() === 'DELETE') {
      onDelete?.();
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true }),
      });
    } else {
      await route.continue();
    }
  });
}

/**
 * Stub POST /chat to return a fixed SSE body. Accepts ANY threadId in the body.
 * `bodyFor` may delay (e.g. to observe the submitted loader) and inspect the
 * call index, which is useful for first-vs-second-reply assertions.
 */
export async function stubChatStream(
  page: Page,
  bodyFor: (callIndex: number) => string | Promise<string>,
): Promise<void> {
  let calls = 0;
  await page.route('**/chat', async (route) => {
    if (route.request().method() === 'POST') {
      const body = await bodyFor(calls++);
      await route.fulfill({ status: 200, headers: SSE_HEADERS, body });
    } else {
      await route.continue();
    }
  });
}

/**
 * Serve an SSE body frame-by-frame from a local HTTP server and redirect the
 * browser's /chat POST to it. route.fulfill buffers and delivers the whole body
 * at once (letting React batch everything), so a real socket is needed to make
 * React process many small SSE frames over time — which is the point of the
 * heavy-stream regression. Returns a teardown that stops the route + server.
 */
export async function streamChatOverHttp(
  page: Page,
  fullSSEBody: string,
  frameDelayMs = 1,
): Promise<() => Promise<void>> {
  const server = createServer(async (_req, res) => {
    res.writeHead(200, {
      ...SSE_HEADERS,
      connection: 'keep-alive',
      'access-control-allow-origin': '*',
    });
    const frames = fullSSEBody.split('\n\n').filter(Boolean);
    for (const f of frames) {
      res.write(`${f}\n\n`);
      await new Promise((r) => setTimeout(r, frameDelayMs));
    }
    res.end();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const sseUrl = `http://127.0.0.1:${port}/`;

  await page.route('**/chat', async (route) => {
    if (route.request().method() === 'POST') {
      await route.continue({ url: sseUrl });
    } else {
      await route.continue();
    }
  });

  return async () => {
    await page.unroute('**/chat');
    await new Promise<void>((resolve) => server.close(() => resolve()));
  };
}
