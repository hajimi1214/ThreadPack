import { fileURLToPath } from 'node:url';
import base from '../../../../../playwright.config';

// Reuse the verified production preview; never invoke the build/webServer command.
export default {
  ...base,
  testDir: fileURLToPath(new URL('../../../../../tests/browser/', import.meta.url)),
  webServer: undefined,
};
