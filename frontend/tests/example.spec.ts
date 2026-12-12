import { test, expect } from '@playwright/test';

test('Landing page renders navigation and theme controls', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(/MyMate/);

  const themeBtn = page.getByRole('button', { name: /Toggle theme/i });
  await expect(themeBtn).toBeVisible();
});

test('Auth routes render cleanly for customer, driver, and admin portals', async ({ page }) => {
  await page.goto('/user/login');
  await expect(page.locator('form')).toBeVisible();

  await page.goto('/driver/login');
  await expect(page.locator('form')).toBeVisible();

  await page.goto('/admin/login');
  await expect(page.getByPlaceholder(/Admin Security Code/i).or(page.locator('input[type="password"]')).first()).toBeVisible();
});
