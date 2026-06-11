/**
 * UI integration tests for streaming behavior against a mocked backend.
 * (Not end-to-end — every network call is route-stubbed.)
 */
import { test, expect } from '@playwright/test';
import {
  CONV_ID,
  MOCK_CONVERSATIONS,
  buildHeavySSEBody,
  buildRetrievalOnlySSEBody,
  buildSSEBody,
  buildTextOnlySSEBody,
  buildLongStoredMessages,
} from './fixtures';
import {
  stubChatStream,
  stubConversations,
  stubMessages,
  streamChatOverHttp,
} from './helpers';

test.describe('Streaming (mocked backend)', () => {
  test('streaming loader shows while waiting for response and hides on completion', async ({ page }) => {
    await stubConversations(page, []);
    // Delay the full response so we can observe the submitted-loader.
    await stubChatStream(page, async () => {
      await new Promise((resolve) => setTimeout(resolve, 400));
      return buildSSEBody();
    });

    await page.goto('/');
    await page.waitForLoadState('networkidle');

    const textarea = page.getByPlaceholder('Ask about any product…');
    await textarea.fill('show me laptops');
    await page.getByTitle('Send').click();

    // The submitted-loader (3-dot bounce) appears while status === 'submitted'.
    await expect(page.getByTestId('submitted-loader')).toBeVisible({ timeout: 2000 });

    await expect(page.locator('article.product-card').first()).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('submitted-loader')).toHaveCount(0);
    await expect(page.getByTestId('streaming-dot')).toHaveCount(0);
  });

  test('carousel skeleton shows while products are pending, then swaps for the carousel', async ({ page }) => {
    await stubConversations(page, []);
    // Frame-by-frame delivery (250ms apart) opens a real window between the
    // retrieval call starting and the curated showProducts output arriving.
    const teardown = await streamChatOverHttp(page, buildSSEBody(), 250);
    try {
      await page.goto('/');
      await page.waitForLoadState('networkidle');

      await page.getByPlaceholder('Ask about any product…').fill('show me laptops');
      await page.getByTitle('Send').click();

      // Pending phase: skeleton visible before any carousel exists.
      await expect(page.getByTestId('carousel-skeleton')).toBeVisible({ timeout: 5000 });
      await expect(page.getByTestId('product-section')).toHaveCount(0);

      // Settled: curated carousel replaces the skeleton.
      await expect(page.getByTestId('product-section')).toBeVisible({ timeout: 15000 });
      await expect(page.getByTestId('carousel-skeleton')).toHaveCount(0);
    } finally {
      await teardown();
    }
  });

  test('scrolled-up user sees New response pill, not an auto-scroll', async ({ page }) => {
    await stubConversations(page, MOCK_CONVERSATIONS);
    await stubMessages(page, buildLongStoredMessages());
    // Text-only stream so the new reply just appends below.
    await stubChatStream(page, () => buildTextOnlySSEBody());

    await page.goto(`/?c=${CONV_ID}`);
    await page.waitForLoadState('networkidle');

    const scroller = page.locator('div.overflow-y-auto').first();
    await expect(scroller).toBeVisible();

    const overflows = await scroller.evaluate((el) => el.scrollHeight - el.clientHeight > 120);
    expect(overflows).toBe(true);

    // Scroll to the top (user reading history).
    await scroller.evaluate((el) => { el.scrollTop = 0; });
    await page.waitForTimeout(100);
    const beforeTop = await scroller.evaluate((el) => el.scrollTop);

    await expect(page.getByTestId('new-response-pill')).toHaveCount(0);

    await page.getByPlaceholder('Ask about any product…').fill('another question');
    await page.getByTitle('Send').click();

    // The stubbed reply arrives. We must NOT have been yanked to the bottom.
    const pill = page.getByTestId('new-response-pill');
    await expect(pill).toBeVisible({ timeout: 10000 });

    const afterTop = await scroller.evaluate((el) => el.scrollTop);
    expect(afterTop).toBeLessThan(beforeTop + 60);

    // Click the pill → scroll to bottom (smooth) → pill disappears.
    await pill.click();
    await expect(pill).toHaveCount(0, { timeout: 5000 });

    await expect
      .poll(
        async () =>
          scroller.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight <= 80),
        { timeout: 5000 },
      )
      .toBe(true);
  });

  test('retrieval-only stream still renders a carousel after finish (fallback)', async ({ page }) => {
    await stubConversations(page, []);
    await stubChatStream(page, () => buildRetrievalOnlySSEBody());

    await page.goto('/');
    await page.waitForLoadState('networkidle');

    await page.getByPlaceholder('Ask about any product…').fill('show me laptops');
    await page.getByTitle('Send').click();

    // No showProducts part → the retrieval carousel renders as the post-finish
    // fallback, with the filter-derived header ("Laptops") and the userNote.
    await expect(page.locator('article.product-card')).toHaveCount(3, { timeout: 15000 });
    await expect(page.getByTestId('section-title')).toHaveText('Laptops');
    await expect(page.getByText('All three are in stock and ship free.')).toBeVisible();
  });

  test('heavy streamed response does not crash (no pageerror)', async ({ page }) => {
    await stubConversations(page, []);

    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const teardown = await streamChatOverHttp(page, buildHeavySSEBody());
    try {
      await page.goto('/');
      await page.waitForLoadState('networkidle');

      await page.getByPlaceholder('Ask about any product…').fill('show me laptops');
      await page.getByTitle('Send').click();

      // Carousel (from the curated showProducts part) + follow-up chips settle.
      await expect(page.locator('article.product-card').first()).toBeVisible({ timeout: 20000 });
      await expect(page.getByTestId('follow-up-chip').first()).toBeVisible({ timeout: 20000 });
      // The full markdown body finished (last sentence present), not truncated.
      await expect(page.getByText('narrow it down further', { exact: false })).toBeVisible({
        timeout: 20000,
      });
      await page.waitForTimeout(500);

      expect(pageErrors, `pageerrors: ${pageErrors.join(' | ')}`).toHaveLength(0);
    } finally {
      await teardown();
    }
  });
});
