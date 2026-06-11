/**
 * Real end-to-end smoke test — NO route mocking. Drives the actual app against a
 * live stack (web on 5173, server on 4111, Postgres up). Run via:
 *   npm run test:e2e:full
 * It is excluded from the default playwright.config.ts (testIgnore) and uses
 * playwright.fullstack.config.ts, which expects the stack to already be running.
 *
 * Flow: send a real prompt → assert assistant text + a product carousel render →
 * reload → the conversation appears in the sidebar → open it → history re-renders
 * the carousel → delete it → it disappears. Timeouts are generous: model turns
 * take 10–30s.
 */
import { test, expect } from '@playwright/test';

const PROMPT = 'show me laptops under $2000';

test.describe('Full-stack smoke (live backend, unmocked)', () => {
  test('send a prompt, persist, reopen from history, and delete', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Shopwise' })).toBeVisible();

    // Send a real prompt through the normal composer path.
    const textarea = page.getByPlaceholder('Ask about any product…');
    await textarea.fill(PROMPT);
    await page.getByTitle('Send').click();

    // The user bubble echoes immediately.
    await expect(page.getByText(PROMPT).first()).toBeVisible();

    // Assistant text renders (markdown prose) within a model turn.
    await expect(page.locator('.prose-chat').first()).toBeVisible({ timeout: 90_000 });

    // A product carousel with at least one product card renders.
    await expect(page.locator('article.product-card').first()).toBeVisible({ timeout: 90_000 });

    // The thread should now be reflected in the URL (?c=...).
    await expect.poll(() => page.url(), { timeout: 30_000 }).toContain('?c=');

    // Reload from the root — the conversation should appear in the sidebar.
    await page.goto('/');
    const item = page.getByTestId('conversation-item').first();
    await expect(item).toBeVisible({ timeout: 30_000 });

    // Open it — history re-renders the carousel from stored messages.
    await item.click();
    await expect(page.locator('article.product-card').first()).toBeVisible({ timeout: 30_000 });

    // Delete it via the inline confirm flow → it disappears from the sidebar.
    const row = page.getByTestId('conversation-item').first();
    await row.hover();
    await row.getByTestId('delete-trigger').click();
    await page.getByTestId('confirm-delete').click();

    await expect(page.getByTestId('conversation-item')).toHaveCount(0, { timeout: 30_000 });
  });
});
