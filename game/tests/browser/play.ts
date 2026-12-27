import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';

/** Plays through the real interface with real key presses. */

export const playerAt = (page: Page) => page.locator('canvas').getAttribute('data-player');

export async function startRun(page: Page, seed: number, ai = 'mock'): Promise<void> {
  await page.goto(`/?seed=${seed}&ai=${ai}`);
  await draftCrew(page);
}

/** From the title screen to the first room, always taking the first card. */
export async function draftCrew(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Start a breakout' }).click();
  await page.locator('.card').first().click();
  for (let picked = 1; picked <= 4; picked++) {
    await expect(page.getByRole('heading', { name: `${picked} of 4` })).toBeVisible();
    await page.locator('.card').first().click();
  }
  await expect(page.locator('.sidebar')).toBeVisible();
}

export async function walkToMarker(page: Page): Promise<void> {
  await expect(page.getByText('to start the huddle at the yellow marker')).toBeVisible();
  await page.keyboard.down('w');
  await expect(page.locator('.prompt', { hasText: 'Start the huddle' })).toBeVisible({ timeout: 15_000 });
  await page.keyboard.up('w');
}

/** Skips lines with a key until the crew stops talking. */
export async function hearEveryoneOut(page: Page): Promise<void> {
  await expect(page.locator('.bubble')).toBeVisible();
  for (let i = 0; i < 12 && (await page.locator('.bubble').isVisible()); i++) await page.keyboard.press('Space');
  await expect(page.locator('.bubble')).toBeHidden();
}

export async function say(page: Page, message: string): Promise<void> {
  await expect(page.getByRole('textbox')).toBeFocused();
  await page.keyboard.type(message);
  await expect(page.getByRole('textbox')).toHaveValue(message);
  await page.keyboard.press('Enter');
  await expect(page.locator('.said-by-player').last()).toContainText(message);
}

export async function callVote(page: Page, option: 'A' | 'B' | 'C'): Promise<void> {
  await page.getByRole('radio').nth('ABC'.indexOf(option)).click();
  await page.getByRole('button', { name: `Vote ${option} and call the vote` }).click();
  await expect(page.locator('.ballots')).toBeVisible();
}

export async function finishVote(page: Page): Promise<void> {
  const roll = page.getByRole('button', { name: 'Roll the die' });
  for (let i = 0; i < 12 && !(await roll.isEnabled()); i++) {
    await page.keyboard.press('Space');
    await page.waitForTimeout(50);
  }
  await roll.click();
  await page.getByRole('button', { name: 'Carry on' }).click();
}

/** One message for plan B in every room, and always the first power-up. */
export async function playToTheEnd(page: Page): Promise<void> {
  const end = page.locator('.screen.end');
  while (!(await end.isVisible())) {
    await walkToMarker(page);
    await page.keyboard.press('e');
    await hearEveryoneOut(page);
    await say(page, 'Plan B, people!');
    await hearEveryoneOut(page);
    await callVote(page, 'B');
    await finishVote(page);
    await expect(page.locator('.powerups, .screen.end')).toBeVisible();
    if (await end.isVisible()) break;
    await page.locator('.powerups .card').first().click();
    await page.getByRole('button', { name: 'Carry on' }).click();
  }
}
