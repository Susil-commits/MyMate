import { test, expect } from '@playwright/test';

test('Driver directory and filter controls load properly', async ({ page }) => {
  await page.goto('/drivers');

  await expect(page).toHaveTitle(/MyMate/);
  await expect(page.getByRole('heading', { name: 'Verified Chauffeurs' })).toBeVisible();

  const searchInput = page.getByPlaceholder('City or area');
  await expect(searchInput).toBeVisible();

  await expect(page.getByRole('button', { name: 'Smart Match' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Live Radar' })).toBeVisible();
});
