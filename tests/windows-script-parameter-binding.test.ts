import assert from 'node:assert/strict';
import { access, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { test } from 'node:test';

test('Windows installer, uninstaller and client setup reject unknown parameters', { skip: process.platform !== 'win32' }, async () => {
  const root = await mkdtemp(join(process.env.THREADPACK_TEST_TEMP ?? tmpdir(), 'threadpack-script-parameters-'));
  const localAppData = join(root, 'local-app-data');
  const userProfile = join(root, 'user-profile');
  const backupPath = join(root, 'backup.jsonl');
  const powershellPath = join(process.env.SystemRoot ?? 'C:\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const cases = [
    { script: 'Install-ThreadPack.ps1', unknownParameter: '-DestinationPath', arguments: ['-DestinationPath', join(root, 'install-target'), '-NoShortcuts'] },
    { script: 'Uninstall-ThreadPack.ps1', unknownParameter: '-DestinationPath', arguments: ['-DestinationPath', join(root, 'uninstall-target')] },
    { script: 'Setup-ThreadPack-McpClient.ps1', unknownParameter: '-DataDirecory', arguments: [
      '-ProjectId', 'parameter-test-project', '-BackupPath', backupPath, '-DataDirecory', join(root, 'credential-data'),
    ] },
  ];

  try {
    await mkdir(localAppData);
    await mkdir(userProfile);
    await writeFile(backupPath, '', 'utf8');

    for (const testCase of cases) {
      const result = spawnSync(powershellPath, [
        '-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File',
        resolve('scripts/windows', testCase.script), ...testCase.arguments,
      ], {
        encoding: 'utf8', windowsHide: true,
        env: { ...process.env, LOCALAPPDATA: localAppData, USERPROFILE: userProfile, TEMP: root, TMP: root },
      });
      const output = (result.stdout ?? '') + (result.stderr ?? '');
      assert.notEqual(result.status, 0, testCase.script + ' accepted an unknown parameter.');
      assert.ok(output.includes(testCase.unknownParameter.slice(1)),
        testCase.script + ' failed for a reason other than parameter binding: ' + output);
    }

    await assert.rejects(access(join(localAppData, 'Programs', 'ThreadPack')), { code: 'ENOENT' });
    await assert.rejects(access(join(userProfile, '.threadpack-mcp')), { code: 'ENOENT' });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
