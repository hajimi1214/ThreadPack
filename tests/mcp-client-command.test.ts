import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rmdir, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { parseArgs } from 'node:util';
import { buildMcpClientCommand } from '../src/projects/mcp-client-command';
import type { McpClientCommandInput } from '../src/projects/mcp-client-command';

const base: McpClientCommandInput = {
  operation: 'list', shell: 'powershell', executable: 'threadpack', registryPath: 'C:\\Synthetic Credentials\\registry.json',
  clientId: 'codex', projectId: 'project:scope-1', allowCandidateUpdates: false, allowTaskCoordination: false,
};

function command(overrides: Partial<McpClientCommandInput> = {}) {
  const result = buildMcpClientCommand({ ...base, ...overrides });
  assert.equal(result.ok, true);
  if (!result.ok) throw new Error('Expected a generated command.');
  return result;
}

test('client command arguments bind every operation to its exact project and preserve permission separation', () => {
  const common = ['--registry=C:\\Synthetic Credentials\\registry.json', '--project-id', base.projectId];
  assert.deepEqual(command({ clientId: '' }).args, ['mcp-client', 'list', ...common]);
  assert.deepEqual(command({ operation: 'issue' }).args, ['mcp-client', 'issue', ...common, '--id', 'codex']);
  assert.deepEqual(command({ operation: 'issue', allowCandidateUpdates: true }).args,
    ['mcp-client', 'issue', ...common, '--id', 'codex', '--allow-candidate-updates']);
  assert.deepEqual(command({ operation: 'issue', allowTaskCoordination: true }).args,
    ['mcp-client', 'issue', ...common, '--id', 'codex', '--allow-task-coordination']);
  for (const operation of ['rotate', 'revoke'] as const) {
    assert.deepEqual(command({ operation, allowCandidateUpdates: true, allowTaskCoordination: true }).args,
      ['mcp-client', operation, ...common, '--id', 'codex']);
  }
  const withIgnoredToken = buildMcpClientCommand(Object.assign({ ...base }, { clientToken: 'synthetic-secret-never-forwarded' }));
  assert.equal(JSON.stringify(withIgnoredToken).includes('synthetic-secret-never-forwarded'), false);
});

test('client helper command places a downloaded standalone CLI path before mcp-client', () => {
  const bundlePath = 'C:\\Program Files\\ThreadPack\\threadpack-1.7.1.mjs';
  const result = command({ executable: 'node', prefixArgs: [bundlePath], shell: 'posix' });

  assert.deepEqual(result.args, [bundlePath, 'mcp-client', 'list', '--registry=C:\\Synthetic Credentials\\registry.json',
    '--project-id', base.projectId]);
  assert.deepEqual(JSON.parse(result.argvJson), { executable: 'node', args: result.args });
  assert.equal(result.shellText,
    `'node' '${bundlePath}' 'mcp-client' 'list' '--registry=C:\\Synthetic Credentials\\registry.json' '--project-id' '${base.projectId}'`);
});

test('client command validation rejects invalid identities, unsafe controls and directory paths without runnable output', () => {
  const invalid: [Partial<McpClientCommandInput>, string][] = [
    [{ executable: ' ' }, 'missing-command'], [{ registryPath: '' }, 'missing-registry'],
    [{ operation: 'issue', clientId: 'Codex' }, 'invalid-client-id'],
    [{ operation: 'rotate', clientId: ' codex' }, 'invalid-client-id'],
    [{ projectId: 'project ' }, 'invalid-project-id'], [{ projectId: '' }, 'invalid-project-id'],
    [{ registryPath: 'C:\\Synthetic\\' }, 'registry-is-directory'],
    [{ registryPath: 'C:\\Synthetic\tregistry.json' }, 'unsupported-input'],
    [{ executable: 'threadpack\nnext' }, 'unsupported-input'],
    [{ executable: 'node', prefixArgs: ['-bundle.mjs'] }, 'unsupported-input'],
    [{ executable: 'node', prefixArgs: ['C:\\Synthetic\\threadpack\n.mjs'] }, 'unsupported-input'],
    [{ registryPath: 'path\u2028next' }, 'unsupported-input'],
    [{ registryPath: 'x'.repeat(4097) }, 'unsupported-input'],
  ];
  for (const [overrides, reason] of invalid) {
    assert.deepEqual(buildMcpClientCommand({ ...base, ...overrides }), { ok: false, reason });
  }
});

test('PowerShell falls back to exact argv JSON for special paths while POSIX quotes each literal argument', () => {
  const registryPath = "C:\\Synthetic Credentials\\O'Brien & $HOME\\registry.json";
  const fallback = command({ registryPath });
  assert.equal(fallback.shellFallback, true);
  assert.equal(fallback.shellText, null);
  assert.deepEqual(JSON.parse(fallback.argvJson), { executable: base.executable, args: fallback.args });
  assert.equal(fallback.args[2], `--registry=${registryPath}`);
  const posix = command({ shell: 'posix', registryPath });
  assert.equal(posix.shellFallback, false);
  assert.equal(posix.shellText,
    `'threadpack' 'mcp-client' 'list' '--registry=C:\\Synthetic Credentials\\O'"'"'Brien & $HOME\\registry.json' '--project-id' 'project:scope-1'`);
  for (const registry of ['%TEMP%/registry.json', '~/registry.json', 'C:\\Program Files (x86)\\registry.json']) {
    assert.equal(command({ registryPath: registry }).shellText, null);
    assert.equal(command({ registryPath: registry, shell: 'posix' }).args[2], `--registry=${registry}`);
  }
});

test('a leading-dash registry remains one parseable option value and locale keys cover the full guide', async () => {
  const result = command({ registryPath: '-registry.json' });
  const parsed = parseArgs({ args: result.args.slice(2), options: {
    registry: { type: 'string' }, 'project-id': { type: 'string' },
  } });
  assert.equal(parsed.values.registry, '-registry.json');
  assert.equal(parsed.values['project-id'], base.projectId);
  const { dictionary, SUPPORTED_LANGUAGES } = await import('../src/i18n');
  const keys = Object.keys(dictionary('en')).filter(key => key.startsWith('mcpClientCommand'));
  assert.ok(keys.length >= 24);
  for (const language of SUPPORTED_LANGUAGES) {
    const localized = dictionary(language.code);
    for (const key of keys) assert.equal(typeof localized[key as keyof typeof localized], 'string');
  }
});

test('Windows PowerShell preserves generated argv through synthetic cmd and ps1 wrappers with spaces and Chinese paths', {
  skip: process.platform !== 'win32' ? 'Synthetic Windows launcher forwarding is Windows-specific.' : false,
}, async () => {
  const directory = await mkdtemp(join(tmpdir(), 'threadpack-command-argv-'));
  const wrapperDirectory = join(directory, '合成 命令');
  const capture = join(wrapperDirectory, 'capture.cjs');
  const cmdWrapper = join(wrapperDirectory, 'threadpack.cmd');
  const psWrapper = join(wrapperDirectory, 'threadpack.ps1');
  const output = join(directory, 'received.json');
  const files: string[] = [];
  try {
    await mkdir(wrapperDirectory);
    await writeFile(capture, "require('node:fs').writeFileSync(process.env.THREADPACK_ARGV_CAPTURE, JSON.stringify(process.argv.slice(2)));\n");
    files.push(capture);
    await writeFile(cmdWrapper, `@echo off\r\n"${process.execPath}" "%~dp0capture.cjs" %*\r\n`);
    files.push(cmdWrapper);
    const quotedNode = `'${process.execPath.replaceAll("'", "''")}'`;
    await writeFile(psWrapper, `\ufeff& ${quotedNode} (Join-Path $PSScriptRoot 'capture.cjs') @args\r\nexit $LASTEXITCODE\r\n`);
    files.push(psWrapper);
    const powershell = resolve(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    for (const executable of [cmdWrapper, psWrapper]) {
      const result = command({ executable, operation: 'issue', registryPath: join(directory, '项目 资料', 'registry.json'),
        allowCandidateUpdates: true, allowTaskCoordination: true });
      assert.equal(result.shellFallback, false);
      assert.ok(result.shellText);
      const execution = spawnSync(powershell, ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
        '-Command', `${result.shellText}\nexit $LASTEXITCODE`], {
        encoding: 'utf8', windowsHide: true, timeout: 15_000,
        env: { ...process.env, THREADPACK_ARGV_CAPTURE: output },
      });
      assert.equal(execution.status, 0, execution.stderr);
      assert.deepEqual(JSON.parse(await readFile(output, 'utf8')), result.args);
      await unlink(output);
    }
  } finally {
    await unlink(output).catch(error => { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; });
    for (const file of files.reverse()) await unlink(file);
    await rmdir(wrapperDirectory);
    await rmdir(directory);
  }
});
