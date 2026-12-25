import type { ChildProcess } from 'node:child_process';
import { spawn } from 'node:child_process';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { callVote, finishVote, hearEveryoneOut, playToTheEnd, say, startRun, walkToMarker } from './play.ts';

/** Plays against the real server, with only Claude itself replaced. See server/tests/fake_server.py. */
let server: ChildProcess;
let port: number;

test.beforeEach(async ({ page }, info) => {
  port = 8100 + info.parallelIndex;
  server = spawn('.venv/bin/uvicorn', ['tests.fake_server:app', '--port', String(port)], { cwd: '../server' });
  await expect
    .poll(() => fetch(`http://localhost:${port}/health`).then((r) => r.ok, () => false), { timeout: 20_000 })
    .toBe(true);

  // The game always calls port 8000. Send that to this test's own server instead.
  await page.route('http://localhost:8000/**', async (route) => {
    const request = route.request();
    try {
      const response = await fetch(request.url().replace(':8000', `:${port}`), {
        method: request.method(),
        headers: { 'content-type': 'application/json', origin: 'http://localhost:4173' },
        body: request.postData(),
      });
      await route.fulfill({
        status: response.status,
        headers: { ...Object.fromEntries(response.headers), 'access-control-allow-origin': '*' },
        body: await response.text(),
      });
    } catch {
      await route.abort('connectionrefused');
    }
  });
});

test.afterEach(() => {
  server.kill();
});

async function stopServer(): Promise<void> {
  const stopped = new Promise((resolve) => server.once('exit', resolve));
  server.kill();
  await stopped;
}

const log = (page: Page) => page.locator('.log');

test('a full run works live', async ({ page }) => {
  test.setTimeout(90_000);
  const warnings: string[] = [];
  page.on('console', (message) => {
    if (message.text().startsWith('No live reply')) warnings.push(message.text());
  });
  await startRun(page, 4, 'live');
  await playToTheEnd(page);
  await expect(page.locator('.screen.end')).toBeVisible();
  // Any broken promise has a live excuse too.
  for (const excuse of await page.locator('.promises q').allTextContents()) expect(excuse).toContain('Live excuse');
  expect(warnings).toEqual([]);
});

test('stopping the server mid-run switches to canned lines', async ({ page }) => {
  test.setTimeout(90_000);
  const crashes: string[] = [];
  page.on('pageerror', (error) => crashes.push(error.message));
  await startRun(page, 4, 'live');
  await walkToMarker(page);
  await page.keyboard.press('e');
  await hearEveryoneOut(page);
  await expect(log(page)).toContainText('Live line 0-0.');

  // Stops in the middle of a huddle, the worst moment.
  await stopServer();
  await say(page, 'Plan B, people!');
  await hearEveryoneOut(page);
  const reaction = log(page).locator(':scope > div').nth(1).locator('p:not(.said-by-player)');
  expect(await reaction.count()).toBeGreaterThanOrEqual(3);
  await expect(reaction.filter({ hasText: 'Live line' })).toHaveCount(0);

  await callVote(page, 'B');
  await finishVote(page);
  await page.locator('.powerups .card').first().click();
  await page.getByRole('button', { name: 'Carry on' }).click();
  await playToTheEnd(page);
  await expect(page.locator('.screen.end')).toBeVisible();
  expect(crashes).toEqual([]);
});

test('a fourth message is impossible', async ({ page }) => {
  await startRun(page, 4, 'live');
  await walkToMarker(page);
  await page.keyboard.press('e');
  await hearEveryoneOut(page);
  for (const message of ['One', 'Two', 'Three']) {
    await say(page, message);
    await hearEveryoneOut(page);
  }
  await expect(page.getByText('No messages left. Time to vote.')).toBeVisible();
  await expect(page.getByRole('textbox')).toHaveCount(0);
  await expect(page.locator('.said-by-player')).toHaveCount(3);
});
