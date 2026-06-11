/**
 * UI integration tests for conversation history, new chat, and delete against a
 * mocked backend. (Not end-to-end — every network call is route-stubbed.)
 */
import { test, expect } from '@playwright/test';
import { CONV_ID, MOCK_CONVERSATIONS, buildSSEBody } from './fixtures';
import { stubChatStream, stubConversations, stubMessages } from './helpers';

test.describe('Conversations (mocked backend)', () => {
  test.beforeEach(async ({ page }) => {
    await stubConversations(page, MOCK_CONVERSATIONS);
    await stubMessages(page);
    await stubChatStream(page, () => buildSSEBody());
  });

  test('loading with ?c=id param renders history from messages endpoint', async ({ page }) => {
    await page.goto(`/?c=${CONV_ID}`);
    await page.waitForLoadState('networkidle');

    const cards = page.locator('article.product-card');
    await expect(cards).toHaveCount(3, { timeout: 15000 });
    await expect(page.getByText('Apple MacBook Pro')).toBeVisible();
    await expect(page.getByText('Dell XPS 15')).toBeVisible();
  });

  test('clicking new chat clears the conversation', async ({ page }) => {
    await page.goto(`/?c=${CONV_ID}`);
    await page.waitForLoadState('networkidle');

    await expect(page.locator('article.product-card').first()).toBeVisible({ timeout: 15000 });

    await page.getByRole('button', { name: 'New chat' }).first().click();

    await expect(page.getByRole('heading', { name: 'Shopwise' })).toBeVisible({ timeout: 5000 });
    await expect(page.locator('article.product-card')).toHaveCount(0);
    expect(page.url()).not.toContain('?c=');
  });

  test('delete confirm morphs the row inline; Cancel restores, Delete removes', async ({ page }) => {
    let conversations = [...MOCK_CONVERSATIONS];

    // Re-stub conversations so the list reflects deletions, and wire DELETE to it.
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
});
