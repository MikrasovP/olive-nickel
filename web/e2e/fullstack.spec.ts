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
 *
 * The prompt carries a short unique token so the test can locate its own
 * conversation by title without relying on a globally empty database. Only rows
 * whose title contains that token are ever counted or interacted with.
 */
import { test, expect } from '@playwright/test';

const BASE_PROMPT = 'show me laptops under $2000';

test.describe('Full-stack smoke (live backend, unmocked)', () => {
  test('send a prompt, persist, reopen from history, and delete', async ({ page }) => {
    // Unique token appended to the prompt so the sidebar title is identifiable.
    // base-36 timestamp keeps it short; total prompt stays well within the
    // 60-char title truncation applied by the server.
    const token = `t${Date.now().toString(36)}`;
    const PROMPT = `${BASE_PROMPT} ${token}`;

    await page.goto('/');
    // Wait for the initial conversations fetch to complete so the React tree is
    // fully stable before interacting with the composer.
    await page.waitForLoadState('networkidle');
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

    // After the model turn completes, onResponseComplete refreshes the sidebar.
    // Wait for the new conversation to appear there (guarantees the server has
    // persisted the messages) before navigating away to a clean root load.
    await expect(
      page.getByTestId('conversation-item').filter({ hasText: token }),
    ).toHaveCount(1, { timeout: 30_000 });

    // Reload from the root — the conversation should appear in the sidebar.
    // Locate it by the unique token in its title; pre-existing conversations
    // won't match, keeping the test independent of DB state.
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    const item = page.getByTestId('conversation-item').filter({ hasText: token });
    await expect(item).toHaveCount(1, { timeout: 30_000 });

    // Open it — history re-renders the carousel from stored messages.
    await item.click();
    await expect(page.locator('article.product-card').first()).toBeVisible({ timeout: 30_000 });

    // Delete it via the inline confirm flow → only that titled row disappears.
    const row = page.getByTestId('conversation-item').filter({ hasText: token });
    await row.hover();
    await row.getByTestId('delete-trigger').click();
    await page.getByTestId('confirm-delete').click();

    await expect(
      page.getByTestId('conversation-item').filter({ hasText: token }),
    ).toHaveCount(0, { timeout: 30_000 });
  });
});
