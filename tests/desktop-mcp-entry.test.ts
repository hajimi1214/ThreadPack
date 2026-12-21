import assert from 'node:assert/strict';
import { access, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { after, before, test } from 'node:test';
import { build } from 'esbuild';

let temporaryDirectory: string;
let entryPath: string;

before(async () => {
  const root = process.env.THREADPACK_MCP_ENTRY_TEST_ROOT ?? join(tmpdir(), 'threadpack-mcp-entry-tests');
  await mkdir(root, { recursive: true });
  temporaryDirectory = await mkdtemp(join(root, 'entry-'));
  entryPath = join(temporaryDirectory, 'mcp-server-cli.mjs');
  await build({
    entryPoints: [resolve('desktop/mcp-server-cli.ts')],
    outfile: entryPath,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    define: { __THREADPACK_VERSION__: JSON.stringify('entry-regression-test') },
  });
});

after(async () => {
  if (temporaryDirectory) await rm(temporaryDirectory, { recursive: true, force: true });
});

function runEntry(arguments_: string[]) {
  return spawnSync(process.execPath, [entryPath, ...arguments_], {
    encoding: 'utf8',
    windowsHide: true,
    timeout: 20_000,
    env: { ...process.env, TEMP: temporaryDirectory, TMP: temporaryDirectory },
  });
}

async function assertFileMissing(path: string): Promise<void> {
  await assert.rejects(access(path), { code: 'ENOENT' });
}

test('packaged desktop entry preserves direct MCP server check mode', async () => {
  const backupPath = join(temporaryDirectory, 'direct-server-project.jsonl');
  await writeFile(backupPath, JSON.stringify({
    type: 'threadpack_project',
    version: 2,
    projectId: 'desktop-entry-project',
    createdAt: 1,
    project: { name: 'Desktop entry fixture', summary: '', importantNotes: '', createdAt: 1, updatedAt: 1 },
    sessionCount: 0,
    revisionCount: 0,
    factCount: 0,
  }) + '\n', 'utf8');

  const result = runEntry(['--check', '--backup', backupPath]);

  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).status, 'ready');
});

test('packaged desktop entry dispatches invalid probe options to probe-specific validation', async () => {
  const registryPath = join(temporaryDirectory, 'invalid-probe-registry.json');
  const result = runEntry([
    'mcp-client', 'probe',
    '--registry', registryPath,
    '--launcher', join(temporaryDirectory, 'unused-launcher.ps1'),
    '--credential', join(temporaryDirectory, 'unused-credential.dpapi'),
    '--backup', join(temporaryDirectory, 'unused-project.jsonl'),
    '--project-id', 'desktop-entry-project',
    '--id', 'desktop-entry-probe',
    '--client-token-env', 'THREADPACK_ENTRY_PROBE_TOKEN',
    '--timeout-ms', '1000',
  ]);

  assert.equal(result.status, 1);
  assert.match(result.stderr, /TP-MCP-PROBE-ARGUMENTS/);
  assert.doesNotMatch(result.stderr, /Use threadpack mcp --backup/);
  await assertFileMissing(registryPath);
});

for (const command of ['issue', 'list', 'rotate', 'revoke']) {
  test(`packaged desktop entry rejects MCP client ${command} command`, async () => {
    const registryPath = join(temporaryDirectory, `rejected-${command}-registry.json`);
    const result = runEntry([
      'mcp-client', command,
      '--registry', registryPath,
      '--id', 'desktop-entry-client',
      '--project-id', 'desktop-entry-project',
    ]);

    assert.equal(result.status, 1);
    assert.match(result.stderr, /only supports the read-only client probe command/);
    await assertFileMissing(registryPath);
  });
}

test('Windows packaged desktop entry probes synthetic continuation without credential access', { skip: process.platform !== 'win32' }, async () => {
  const backupPath = join(temporaryDirectory, 'synthetic-probe-project.jsonl');
  const launcherPath = join(temporaryDirectory, 'synthetic-client.ps1');
  const credentialPath = join(temporaryDirectory, 'credential-must-not-be-opened.dpapi');
  const registryPath = join(temporaryDirectory, 'registry-must-not-be-created.json');
  const factId = 'desktop-entry-confirmed-fact';
  const sourceVersion = 'a'.repeat(64);
  const previousSourceVersion = 'b'.repeat(64);
  await writeFile(backupPath, JSON.stringify({
    type: 'threadpack_project',
    version: 2,
    projectId: 'desktop-entry-project',
    createdAt: 1,
    project: { name: 'Desktop entry fixture', summary: '', importantNotes: '', createdAt: 1, updatedAt: 1 },
    sessionCount: 0,
    revisionCount: 0,
    factCount: 0,
  }) + '\n', 'utf8');
  await writeFile(launcherPath, [
    "$ErrorActionPreference = 'Stop'",
    "$sourceVersion = 'a' * 64",
    `$factId = '${factId}'`,
    'while ($line = [Console]::In.ReadLine()) {',
    '  $request = ConvertFrom-Json -InputObject $line',
    "  if (-not $request.PSObject.Properties['id']) { continue }",
    '  switch ($request.method) {',
    "    'initialize' { $response = @{ jsonrpc = '2.0'; id = $request.id; result = @{ protocolVersion = '2024-11-05'; capabilities = @{}; serverInfo = @{ name = 'synthetic'; version = '1' } } } }",
    "    'tools/list' { $response = @{ jsonrpc = '2.0'; id = $request.id; result = @{ tools = @(@{ name = 'threadpack_project_context'; inputSchema = @{ type = 'object' } }) } } }",
    "    'tools/call' { $response = @{ jsonrpc = '2.0'; id = $request.id; result = @{ content = @(@{ type = 'text'; text = 'SYNTHETIC_PRIVATE_FACT_TEXT' }); structuredContent = @{ sourceVersion = $sourceVersion; localClientPrincipalAuthenticated = $true; facts = @(@{ id = $factId; status = 'confirmed'; statement = 'SYNTHETIC_PRIVATE_FACT_TEXT' }) } } } }",
    "    default { throw 'Unexpected synthetic probe method.' }",
    '  }',
    '[Console]::Out.WriteLine((ConvertTo-Json -InputObject $response -Depth 10 -Compress))',
    '[Console]::Out.Flush()',
    '}',
  ].join('\n'), 'utf8');

  const result = runEntry([
    'mcp-client', 'probe',
    '--registry', registryPath,
    '--launcher', launcherPath,
    '--credential', credentialPath,
    '--backup', backupPath,
    '--project-id', 'desktop-entry-project',
    '--id', 'desktop-entry-probe',
    '--client-token-env', 'THREADPACK_ENTRY_PROBE_TOKEN',
    '--timeout-ms', '5000',
    '--previous-source-version', previousSourceVersion,
    '--require-source-change',
    '--expected-confirmed-fact-id', factId,
  ]);

  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  const receipt = JSON.parse(result.stdout) as Record<string, unknown>;
  assert.equal(receipt.status, 'ready');
  assert.equal(receipt.sourceVersion, sourceVersion);
  assert.equal(receipt.previousSourceVersion, previousSourceVersion);
  assert.equal(receipt.sourceChanged, true);
  assert.equal(receipt.expectedConfirmedFactId, factId);
  assert.equal(receipt.expectedConfirmed, true);
  assert.equal(receipt.localClientPrincipalAuthenticated, true);
  assert.equal(receipt.externalClientIdentityVerified, false);
  assert.doesNotMatch(result.stdout, /SYNTHETIC_PRIVATE_FACT_TEXT/);
  await assertFileMissing(credentialPath);
  await assertFileMissing(registryPath);
});
