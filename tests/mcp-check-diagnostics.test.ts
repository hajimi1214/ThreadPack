import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'esbuild';
import { after, before, test } from 'node:test';

let folder: string;
let cli: string;

before(async () => {
  folder = await mkdtemp(join(tmpdir(), 'threadpack-mcp-check-'));
  cli = join(folder, 'threadpack.mjs');
  await build({ entryPoints: ['cli/index.ts'], outfile: cli, bundle: true, platform: 'node', format: 'esm', target: 'node20',
    define: { __THREADPACK_VERSION__: JSON.stringify('test') } });
});

after(async () => { await rm(folder, { recursive: true, force: true }); });

test('mcp --check returns a safe actionable diagnostic for a missing project file', async () => {
  const missingBackup = join(folder, 'missing-project.jsonl');
  const result = spawnSync(process.execPath, [cli, 'mcp', '--check', '--backup', missingBackup],
    { encoding: 'utf8', windowsHide: true });
  assert.equal(result.status, 1);
  assert.equal(result.stderr, '');
  const response = JSON.parse(result.stdout.trim()) as {
    status?: string; transport?: string; serverVersion?: string;
    diagnostic?: { code?: string; message?: string; nextStep?: string };
  };
  assert.equal(response.status, 'failed');
  assert.equal(response.transport, 'stdio');
  assert.equal(response.serverVersion, 'test');
  assert.equal(response.diagnostic?.code, 'FILE_NOT_FOUND');
  assert.match(response.diagnostic?.message ?? '', /could not be found/);
  assert.match(response.diagnostic?.nextStep ?? '', /path/);
  assert.ok(!result.stdout.includes(missingBackup), 'diagnostics must not echo local paths');
});

test('mcp --check distinguishes a malformed project backup without exposing parser details', async () => {
  const backup = join(folder, 'invalid-project.jsonl');
  await writeFile(backup, '{"private":"fixture"}\n', 'utf8');
  const result = spawnSync(process.execPath, [cli, 'mcp', '--check', '--backup', backup],
    { encoding: 'utf8', windowsHide: true });
  assert.equal(result.status, 1);
  const response = JSON.parse(result.stdout.trim()) as { diagnostic?: { code?: string; message?: string; nextStep?: string } };
  assert.equal(response.diagnostic?.code, 'INVALID_PROJECT_BACKUP');
  assert.match(response.diagnostic?.nextStep ?? '', /verified backup/);
  assert.ok(!result.stdout.includes('private'));
});
