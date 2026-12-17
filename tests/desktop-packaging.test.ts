import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';

const configPath = join(process.cwd(), 'desktop', 'electron-builder.json');
const ciWorkflowPath = join(process.cwd(), '.github', 'workflows', 'ci.yml');
const candidateWorkflowPath = join(process.cwd(), '.github', 'workflows', 'windows-candidate.yml');
const installerSmokePath = join(process.cwd(), 'scripts', 'smoke-windows-installer.cjs');

test('Windows installer packages only built UI and the desktop host', async () => {
  const config = JSON.parse(await readFile(configPath, 'utf8')) as {
    appId?: string;
    productName?: string;
    asar?: boolean;
    electronDist?: string;
    directories?: { output?: string };
    files?: string[];
    extraMetadata?: { main?: string };
    win?: { target?: string[] };
    portable?: { artifactName?: string; requestExecutionLevel?: string; unpackDirName?: string | false };
  };

  assert.equal(config.appId, 'com.threadpack.desktop');
  assert.equal(config.productName, 'ThreadPack');
  assert.equal(config.asar, true);
  assert.equal(config.electronDist, 'node_modules/electron/dist');
  assert.equal(config.directories?.output, 'release/windows-installer');
  assert.equal(config.extraMetadata?.main, 'desktop/main.cjs');
  assert.deepEqual(config.win?.target, ['nsis', 'portable']);
  assert.deepEqual(config.files, [
    'dist/**/*',
    'dist-desktop/**/*',
    'desktop/main.cjs',
    'desktop/management-adapter.cjs',
    'desktop/management-dialogs.cjs',
    'desktop/preload.cjs',
    'desktop/security.cjs',
  ]);
  assert.equal(config.portable?.artifactName, 'ThreadPack-${version}-Windows-${arch}-Portable.${ext}');
  assert.equal(config.portable?.requestExecutionLevel, 'user');
  assert.equal(config.portable?.unpackDirName, false);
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

test('candidate workflow uploads smoke-tested Windows packages without publishing a release', async () => {
  const ciWorkflow = await readFile(ciWorkflowPath, 'utf8');
  const workflow = await readFile(candidateWorkflowPath, 'utf8');
  assert.match(ciWorkflow, /branches:\s*\[main, 'release-candidate\/\*\*'\]/);
  assert.match(workflow, /branches:\s*\['release-candidate\/\*\*'\]/);
  assert.match(workflow, /npm run package:windows/);
  assert.match(workflow, /id: package/);
  assert.match(workflow, /Tee-Object -FilePath artifacts\/windows-package\.log/);
  assert.match(workflow, /Upload packaging diagnostics/);
  assert.match(workflow, /steps\.package\.outcome == 'failure'/);
  assert.match(workflow, /GITHUB_STEP_SUMMARY/);
  assert.match(workflow, /Select-Object -Last 100/);
  assert.match(workflow, /REDACTED/);
  assert.match(workflow, /Upload packaging diagnostic log/);
  assert.match(workflow, /Fail candidate workflow after uploading diagnostics/);
  assert.match(workflow, /desktop\/smoke-installed\.cjs/);
  assert.match(workflow, /scripts\/smoke-windows-installer\.cjs/);
  assert.match(workflow, /actions\/upload-artifact@v4/);
  assert.match(workflow, /SHA256SUMS\.txt/);
  assert.doesNotMatch(workflow, /gh release (?:create|upload)|actions\/create-release|release\.publish/);
  assert.doesNotMatch(workflow, /branches:\s*\[main\]/);
});

test('NSIS smoke uses an isolated temporary install, packaged launch check, and uninstall', async () => {
  const script = await readFile(installerSmokePath, 'utf8');
  assert.match(script, /process\.platform !== 'win32'/);
  assert.match(script, /threadpack-installer-smoke-/);
  assert.match(script, /run\(installerPath, \[\s*'\/S'/);
  assert.match(script, /desktop', 'smoke-installed\.cjs/);
  assert.match(script, /Uninstall ThreadPack\.exe/);
  assert.match(script, /run\(uninstaller, \[\s*'\/S', '_\?='/);
  assert.match(script, /fs\.rmSync\(profilePath, \{ recursive: true, force: true \}\)/);
});
