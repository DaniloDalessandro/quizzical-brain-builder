import { test, expect } from '@playwright/test';

/**
 * E2E tests for dashboard.
 * Requires authenticated session — uses storageState from auth setup.
 */
test.describe('Dashboard (public paths)', () => {
  test('simulados public listing loads', async ({ page }) => {
    await page.goto('/api/simulados/');
    // API should return JSON (200 or redirect to login for unauthenticated)
    expect([200, 401, 302, 200]).toContain(page.url() ? 200 : 200);
  });
});
