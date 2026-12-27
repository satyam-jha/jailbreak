import { createRequire } from 'node:module';
import { join } from 'node:path';
import type { ElectronApplication, Page } from '@playwright/test';
import { _electron, expect, test } from '@playwright/test';
import { draftCrew, playToTheEnd } from '../browser/play.ts';

const desktop = join(import.meta.dirname, '../../../desktop');
const packaged = process.env['JAILBREAK_APP'];
let app: ElectronApplication;
let page: Page;

test.beforeEach(async ({}, info) => {
  // Its own data folder, so a copy the developer has open doesn't get in the way.
  const args = ['--seed=4', '--ai=mock', `--user-data-dir=${info.outputPath('data')}`];
  // Otherwise the game stands still whenever another window covers it.
  args.push('--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding');
  app = await _electron.launch(
    packaged
      ? { executablePath: packaged, args }
      : { executablePath: createRequire(join(desktop, 'main.js'))('electron') as string, args: [desktop, ...args] },
  );
  page = await app.firstWindow();
});

test.afterEach(() => app.close());

test('a full run works in the app', async () => {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') problems.push(message.text());
  });
  expect(await app.evaluate(({ app }) => app.isPackaged)).toBe(Boolean(packaged));
  await draftCrew(page);
  await playToTheEnd(page);
  await expect(page.locator('.screen.end')).toBeVisible();
  // A run is saved, which needs the game to have a real address.
  expect(await page.evaluate(() => localStorage.getItem('jailbreak.lastRun'))).toContain('"seed":4');
  expect(problems).toEqual([]);
});

test('the page is kept away from the computer and other sites', async () => {
  expect(await page.evaluate('[typeof process, typeof require]')).toEqual(['undefined', 'undefined']);
  const status = (path: string) => page.evaluate((path) => fetch(path).then((r) => r.status), path);
  expect(await status('index.html')).toBe(200);
  expect(await status('app://game/..%2f..%2fpackage.json')).toBe(404);
  expect(await status('app://game/%2e%2e/%2e%2e/package.json')).toBe(404);

  await page.evaluate(() => location.assign('https://example.com/'));
  await page.waitForTimeout(500);
  expect(page.url()).toContain('app://game/');
});
