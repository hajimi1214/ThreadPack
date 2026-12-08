import { defineConfig } from '@playwright/test';
import { fileURLToPath } from 'node:url';
export default defineConfig({
  testDir: fileURLToPath(new URL('../../../../../tests/browser', import.meta.url)),
  testMatch: 'delayed-task-renewal-import.spec.ts', workers: 1, retries: 0,
  fullyParallel: false, forbidOnly: true, preserveOutput: 'always',
  outputDir: fileURLToPath(new URL('./local-run-1/playwright-output', import.meta.url)),
  reporter: [['list'], ['json', { outputFile: fileURLToPath(new URL('./test-playwright-report-run-1.json', import.meta.url)) }]],
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
  use: { baseURL: `http://127.0.0.1:${process.env.THREADPACK_TEST_PORT ?? '4367'}`,
    headless: true, screenshot: 'off', video: 'off', trace: 'off', serviceWorkers: 'block' },
  // No webServer: root owns the sole product Web build and existing preview.
});
