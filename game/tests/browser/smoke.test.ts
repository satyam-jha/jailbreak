import { expect, test } from '@playwright/test';

test('shows the room and the interface without errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });

  await page.goto('/');
  await expect(page.locator('canvas[data-room="cell"]')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'The cell' })).toBeVisible();
  expect(errors).toEqual([]);
});
