import { fileURLToPath } from 'node:url';
import base from '../../../../../playwright.config';

// Production build and byte identity are verified by the root before browser GO.
// Running this configuration never starts a server or invokes a build.
export default {
  ...base,
  testDir: fileURLToPath(new URL('../../../../../tests/browser/', import.meta.url)),
  testMatch: 'project-evidence-message-pagination.spec.ts',
  forbidOnly: true,
  workers: 1,
  retries: 0,
  projects: [{ name: 'chromium', use: { browserName: 'chromium' as const } }],
  use: { ...base.use, baseURL: 'http://127.0.0.1:4367/', trace: 'off' as const },
  webServer: undefined,
};
