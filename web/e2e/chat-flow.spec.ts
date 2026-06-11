/**
 * UI integration tests for the core chat flow against a mocked backend.
 * (Not end-to-end — every network call is route-stubbed.)
 */
import { test, expect } from '@playwright/test';
import { CURATED_TITLE, MOCK_CONVERSATIONS, buildFollowUpsSSEBody, buildSSEBody } from './fixtures';
import { stubChatStream, stubConversations, stubMessages, stubDelete } from './helpers';

test.describe('Chat flow (mocked backend)', () => {
  test.beforeEach(async ({ page }) => {
    await stubConversations(page, []);
    await stubMessages(page);
    await stubDelete(page);
    await stubChatStream(page, () => buildSSEBody());
  });

  test('shows empty state with suggestion chips on first load', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');

    await expect(page.getByRole('heading', { name: 'Shopwise' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Show me budget laptops/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Gift ideas/i })).toBeVisible();
  });

  test('clicking suggestion chip shows products after streaming', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');

    // After the first response, GET /api/conversations starts returning the thread.
    await stubConversations(page, MOCK_CONVERSATIONS);

    await page.getByRole('button', { name: /Show me budget laptops/i }).click();

    await expect(page.locator('article.product-card').first()).toBeVisible({ timeout: 15000 });
    await expect(page.locator('article.product-card')).toHaveCount(3, { timeout: 10000 });
  });

  test('typing and sending "show me laptops" renders a titled carousel', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');

    await stubConversations(page, MOCK_CONVERSATIONS);

    const textarea = page.getByPlaceholder('Ask about any product…');
    await textarea.fill('show me laptops');
    await page.getByTitle('Send').click();

    const cards = page.locator('article.product-card');
    await expect(cards).toHaveCount(3, { timeout: 15000 });

    // Carousel renders from the curated showProducts part, so the header is the
    // agent's title (not a category badge derived from appliedFilters).
    const sectionTitle = page.getByTestId('section-title');
    await expect(sectionTitle).toBeVisible();
    await expect(sectionTitle).toHaveText(CURATED_TITLE);

    await expect(page.getByText('Apple MacBook Pro')).toBeVisible();
    await expect(page.getByText('Dell XPS 15')).toBeVisible();
    await expect(page.getByText('Lenovo ThinkPad X1')).toBeVisible();

    // Price must be FULLY visible — no horizontal clipping.
    const price = page.getByText('$1299.99');
    await expect(price).toBeVisible();
    const noClip = await price.evaluate((el) => el.scrollWidth <= el.clientWidth + 1);
    expect(noClip).toBe(true);
  });

  test('follow-up chips render after streaming, send on click, and clear', async ({ page }) => {
    await stubConversations(page, MOCK_CONVERSATIONS);

    // The first reply offers a chip ("Compare battery life") the second does NOT,
    // so we can prove the old message's chips are gone after the new reply lands.
    await stubChatStream(page, (call) =>
      call === 0
        ? buildFollowUpsSSEBody(
            ['Show cheaper alternatives', 'Compare battery life', 'What about gaming laptops?'],
            'a',
          )
        : buildFollowUpsSSEBody(['Tell me more', 'Show similar models'], 'b'),
    );

    await page.goto('/');
    await page.waitForLoadState('networkidle');

    const textarea = page.getByPlaceholder('Ask about any product…');
    await textarea.fill('which laptop is best?');
    await page.getByTitle('Send').click();

    await expect(page.getByTestId('follow-up-chip')).toHaveCount(3, { timeout: 15000 });
    await expect(page.getByRole('button', { name: 'Compare battery life' })).toBeVisible();
    await expect(page.getByTestId('follow-up-chips')).toHaveCount(1);

    await page.getByRole('button', { name: 'Compare battery life' }).click();

    await expect(page.getByText('Compare battery life').last()).toBeVisible({ timeout: 10000 });

    await expect(page.getByRole('button', { name: 'Tell me more' })).toBeVisible({
      timeout: 15000,
    });
    // The first message's chips are gone (it's no longer last).
    await expect(page.getByRole('button', { name: 'Compare battery life' })).toHaveCount(0);
    await expect(page.getByTestId('follow-up-chips')).toHaveCount(1);
  });
});
