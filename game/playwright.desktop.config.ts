import { defineConfig } from '@playwright/test';

// Opens the real desktop app. Set JAILBREAK_APP to a packaged app's program file to test that one.
export default defineConfig({ testDir: 'tests/desktop', outputDir: 'test-results/desktop', timeout: 90_000 });
