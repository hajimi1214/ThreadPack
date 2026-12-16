import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';

const configPath = join(process.cwd(), 'desktop', 'electron-builder.json');

test('Windows installer packages only built UI and the desktop host', async () => {
  const config = JSON.parse(await readFile(configPath, 'utf8')) as {
    appId?: string;
    productName?: string;
    asar?: boolean;
    directories?: { output?: string };
    files?: string[];
    extraMetadata?: { main?: string };
    win?: { target?: string; artifactName?: string };
  };

  assert.equal(config.appId, 'com.threadpack.desktop');
  assert.equal(config.productName, 'ThreadPack');
  assert.equal(config.asar, true);
  assert.equal(config.directories?.output, 'release/windows-installer');
  assert.equal(config.extraMetadata?.main, 'desktop/main.cjs');
  assert.equal(config.win?.target, 'nsis');
  assert.deepEqual(config.files, [
    'dist/**/*',
    'desktop/main.cjs',
    'desktop/preload.cjs',
    'desktop/security.cjs',
  ]);
  assert.equal(config.win?.artifactName, 'ThreadPack-${version}-Windows-${arch}-Setup.${ext}');
});

test('Windows installer is per-user and configured to retain local data on uninstall', async () => {
  const config = JSON.parse(await readFile(configPath, 'utf8')) as {
    nsis?: {
      oneClick?: boolean;
      perMachine?: boolean;
      allowElevation?: boolean;
      createDesktopShortcut?: boolean;
      createStartMenuShortcut?: boolean;
      deleteAppDataOnUninstall?: boolean;
      runAfterFinish?: boolean;
    };
  };

  assert.equal(config.nsis?.oneClick, true);
  assert.equal(config.nsis?.perMachine, false);
  assert.equal(config.nsis?.allowElevation, false);
  assert.equal(config.nsis?.createDesktopShortcut, true);
  assert.equal(config.nsis?.createStartMenuShortcut, true);
  assert.equal(config.nsis?.deleteAppDataOnUninstall, false);
  assert.equal(config.nsis?.runAfterFinish, false);
});
