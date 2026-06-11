/**
 * UI integration tests for error handling against a mocked backend.
 * (Not end-to-end — every network call is route-stubbed.)
 */
import { test, expect } from '@playwright/test';
import { buildErrorChunkSSEBody } from './fixtures';
import { stubChatStream, stubConversations, stubConversationsError } from './helpers';

test.describe('Errors (mocked backend)', () => {
  test('backend down on load shows an error toast that auto-dismisses', async ({ page }) => {
    await stubConversationsError(page, 502);

    await page.goto('/');

    const toast = page.getByTestId('toast');
    await expect(toast).toBeVisible({ timeout: 5000 });
    await expect(toast).toContainText("Couldn't load conversations — is the server running?");
    await expect(toast).toHaveAttribute('data-variant', 'error');

    // Auto-dismisses after ~5s (allow margin).
    await expect(toast).toHaveCount(0, { timeout: 8000 });
  });

  test('a raw internal error is shown as generic copy, never verbatim', async ({ page }) => {
    await stubConversations(page, []);
    await stubChatStream(page, () => buildErrorChunkSSEBody());

    await page.goto('/');
    await page.waitForLoadState('networkidle');

    await page.getByPlaceholder('Ask about any product…').fill('show me laptops');
    await page.getByTitle('Send').click();

    // Generic, user-safe copy appears…
    await expect(
      page.getByText('Something went wrong on our side. Please try again.'),
    ).toBeVisible({ timeout: 15000 });
    // …and the raw React-internals text never reaches the DOM.
    await expect(page.getByText('Maximum update depth exceeded', { exact: false })).toHaveCount(0);
    await expect(page.getByText('componentWillUpdate', { exact: false })).toHaveCount(0);
  });
});
