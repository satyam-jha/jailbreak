import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

// On some Macs the test Firefox can't set up its folders in the real ~/Library and quits
// with "Could not find profile folder", so it gets a home folder of its own.
const firefoxHome = join(tmpdir(), 'jailbreak-firefox-home');
for (const folder of ['Application Support', 'Caches']) {
  mkdirSync(join(firefoxHome, 'Library', folder), { recursive: true });
}
const firefoxEnv = { ...process.env, HOME: firefoxHome, CFFIXED_USER_HOME: firefoxHome } as Record<string, string>;

export default defineConfig({
  testDir: 'tests/browser',
  fullyParallel: true,
  use: { baseURL: 'http://localhost:4173' },
  // Tests the finished build, so run `npm run build` first.
  webServer: { command: 'npm run preview', url: 'http://localhost:4173' },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'], launchOptions: { env: firefoxEnv } } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
});
