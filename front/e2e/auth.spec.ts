import { test, expect } from '@playwright/test';

/**
 * E2E tests for authentication flows.
 * These tests require the app to be running at PLAYWRIGHT_BASE_URL.
 * Run with: npx playwright test e2e/auth.spec.ts
 */
test.describe('Authentication', () => {
  test('landing page loads', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle(/Nexus|Quizzical|Brain/i);
  });

  test('unauthenticated user is redirected from dashboard', async ({ page }) => {
    await page.goto('/dashboard/home');
    // Should redirect to login or landing
    await page.waitForURL(url => !url.pathname.startsWith('/dashboard'), { timeout: 10000 });
    const url = page.url();
    expect(url).not.toContain('/dashboard');
  });

  test('login page renders form', async ({ page }) => {
    await page.goto('/login');
    await expect(page.getByRole('textbox', { name: /email/i })).toBeVisible({ timeout: 10000 });
    await expect(page.getByRole('button', { name: /entrar/i })).toBeVisible();
  });

  test('login with wrong credentials shows error', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('textbox', { name: /email/i }).fill('wrong@test.com');
    await page.getByLabel(/senha/i).fill('wrongpassword');
    await page.getByRole('button', { name: /entrar/i }).click();
    await expect(page.getByText(/email|senha|incorretos|inválido/i)).toBeVisible({ timeout: 10000 });
  });
});
