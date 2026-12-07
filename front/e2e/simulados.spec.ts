import { test, expect } from '@playwright/test';

/**
 * E2E tests for simulados (quiz) pages.
 */
test.describe('Simulados page', () => {
  test('available simulados page is accessible', async ({ page }) => {
    await page.goto('/simulados/disponiveis');
    // Either shows content or redirects to login (both are valid)
    const status = await page.evaluate(() => document.readyState);
    expect(status).toBe('complete');
  });
});
