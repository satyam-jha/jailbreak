import { expect, test } from '@playwright/test';
import { hearEveryoneOut, playerAt, playToTheEnd, startRun, walkToMarker } from './play.ts';

const problems: string[] = [];

test.beforeEach(({ page }) => {
  problems.length = 0;
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' || message.text().startsWith('Missing asset')) problems.push(message.text());
  });
});

// Which seeds win and lose with this way of playing is fixed, because every roll comes from the seed.
for (const { name, seed, heading } of [
  { name: 'won', seed: 4, heading: 'You’re out!' },
  { name: 'lost', seed: 1, heading: 'Caught!' },
]) {
  test(`a full run can be ${name} offline, then restarted`, async ({ page, context }) => {
    test.setTimeout(90_000);
    await startRun(page, seed);
    await context.setOffline(true);
    await playToTheEnd(page);

    const end = page.locator('.screen.end');
    await expect(end.getByRole('heading', { name: heading })).toBeVisible();
    await expect(end).toContainText(String(seed));
    await expect(end.locator('.promises li').first()).toContainText('promised');
    await end.getByRole('button', { name: 'Play again' }).click();
    await expect(page.getByRole('heading', { name: 'Who are you in for?' })).toBeVisible();
    expect(problems).toEqual([]);
  });
}

test('typing never moves the character', async ({ page }) => {
  await startRun(page, 4);
  const door = await playerAt(page);
  await walkToMarker(page);
  expect(await playerAt(page)).not.toBe(door);

  // Start the huddle with a walking key still down, as a hurried player would.
  await page.keyboard.down('w');
  await page.keyboard.press('e');
  await hearEveryoneOut(page);
  const box = page.getByRole('textbox');
  await expect(box).toBeFocused();
  await page.keyboard.up('w');

  // Wait until they've walked to their place in the huddle.
  await expect
    .poll(async () => {
      const before = await playerAt(page);
      await page.waitForTimeout(300);
      return before === (await playerAt(page));
    })
    .toBe(true);
  const spot = await playerAt(page);
  const typed = 'we saw a sad dad eat seaweed';
  await page.keyboard.type(typed, { delay: 20 });
  for (const key of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) await page.keyboard.press(key, { delay: 60 });
  await page.waitForTimeout(200);
  await expect(box).toHaveValue(typed);
  expect(await playerAt(page)).toBe(spot);
  expect(problems).toEqual([]);
});

test('missing art shows placeholders and a warning, not a crash', async ({ page }) => {
  const crashes: string[] = [];
  page.on('pageerror', (error) => crashes.push(error.message));
  await page.route(/assets\/(characters|portraits|tiles|moods)\//, (route) => route.abort());
  await startRun(page, 4);
  await walkToMarker(page);
  await page.keyboard.press('e');
  await hearEveryoneOut(page);
  await expect(page.locator('.crew .art-missing')).toHaveCount(4);
  expect(problems.some((text) => text.includes('Missing asset "char.'))).toBe(true);
  expect(crashes).toEqual([]);
});
