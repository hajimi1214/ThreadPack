import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import { mkdtemp, readdir, rmdir, unlink } from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mock, test } from 'node:test';
import { issueMcpClient, listMcpClients } from '../cli/mcp-client-registry';

const windowsOnly = { skip: process.platform !== 'win32' ? 'Windows ACL subprocess diagnostics are platform-specific.' : false };
const hiddenOutput = 'synthetic private subprocess output';

async function withFaultDirectory(run: (directory: string) => Promise<void>): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), 'threadpack-acl-errors-'));
  try {
    await run(directory);
  } finally {
    for (const entry of await readdir(directory)) await unlink(join(directory, entry));
    await rmdir(directory);
  }
}

function installAclResult(result: () => string): { restore(): void } {
  const replacement = ((_file: unknown, _args: unknown, options: { stdio?: unknown }) => {
    assert.equal(options.stdio, 'pipe', 'Raw PowerShell stderr must remain captured, not forwarded to the user.');
    return result();
  }) as unknown as typeof childProcess.execFileSync;
  const method = mock.method(childProcess, 'execFileSync', replacement);
  syncBuiltinESMExports();
  return {
    restore() {
      method.mock.restore();
      syncBuiltinESMExports();
    },
  };
}

test('Windows ACL subprocess failures remain actionable through registry reads without leaking output', windowsOnly, async () => {
  const cases = [
    { name: 'timeout', error: { code: 'ETIMEDOUT', status: null, signal: 'SIGTERM' }, expected: /timed out after 5000 ms/ },
    { name: 'launch', error: { code: 'ENOENT', status: null }, expected: /could not start \(ENOENT\)/ },
    { name: 'exit', error: { status: 1 }, expected: /failed with exit code 1/ },
    { name: 'other', error: { code: 'PRIVATE_UNKNOWN_CODE', status: null }, expected: /did not complete/ },
  ];
  await withFaultDirectory(async directory => {
    const registryPath = join(directory, 'registry.json');
    let calls = 0;
    for (const fixture of cases) {
      const fault = installAclResult(() => {
        calls++;
        throw Object.assign(new Error(hiddenOutput), fixture.error, { stdout: hiddenOutput, stderr: hiddenOutput });
      });
      try {
        await assert.rejects(listMcpClients(registryPath), error => {
          assert.ok(error instanceof Error);
          assert.equal(error.name, 'WindowsRegistryAclError');
          assert.match(error.message, fixture.expected, fixture.name);
          assert.ok(!error.message.includes(hiddenOutput));
          assert.ok(!error.message.includes('PRIVATE_UNKNOWN_CODE'));
          assert.ok(!error.message.includes(directory));
          return true;
        });
      } finally {
        fault.restore();
      }
      assert.deepEqual(await readdir(directory), []);
    }
    assert.equal(calls, cases.length, 'A failed ACL check must not be cached as verified.');
  });
});

test('Windows ACL invalid output remains content-free and cannot grant registry access', windowsOnly, async () => {
  await withFaultDirectory(async directory => {
    for (const output of [hiddenOutput, JSON.stringify(hiddenOutput)]) {
      const fault = installAclResult(() => output);
      try {
        await assert.rejects(listMcpClients(join(directory, 'registry.json')), error => {
          assert.ok(error instanceof Error);
          assert.match(error.message, /Windows ACL check returned invalid data/);
          assert.ok(!error.message.includes(hiddenOutput));
          return true;
        });
      } finally {
        fault.restore();
      }
      assert.deepEqual(await readdir(directory), []);
    }
  });
});

test('Windows ACL wrapper captures real subprocess stderr before reporting a safe error', windowsOnly, async () => {
  await withFaultDirectory(async directory => {
    const marker = 'THREADPACK_SYNTHETIC_PRIVATE_ACL_STDERR';
    const registryModule = new URL('../cli/mcp-client-registry.ts', import.meta.url).href;
    const script = `
      import childProcess from 'node:child_process';
      import { syncBuiltinESMExports } from 'node:module';
      const original = childProcess.execFileSync;
      childProcess.execFileSync = function (_file, _args, options) {
        return original(process.execPath, ['-e', ${JSON.stringify(`process.stderr.write(${JSON.stringify(marker)}); process.exit(1);`)}], options);
      };
      syncBuiltinESMExports();
      const { listMcpClients } = await import(${JSON.stringify(registryModule)});
      try {
        await listMcpClients(${JSON.stringify(join(directory, 'registry.json'))});
        process.exitCode = 2;
      } catch (error) {
        process.stdout.write(JSON.stringify({ message: error.message }));
      }
    `;
    const outcome = childProcess.spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script], {
      encoding: 'utf8', timeout: 15_000, windowsHide: true, stdio: 'pipe',
    });
    assert.equal(outcome.status, 0, outcome.stderr);
    assert.equal(outcome.stderr, '', 'The real failing subprocess must not forward its raw stderr.');
    assert.ok(!outcome.stdout.includes(marker));
    assert.match((JSON.parse(outcome.stdout) as { message: string }).message, /Windows ACL check failed with exit code 1/);
    assert.deepEqual(await readdir(directory), []);
  });
});

test('Windows ACL protection timeout rejects issuance and removes the temporary registry and lock', windowsOnly, async () => {
  await withFaultDirectory(async directory => {
    let protections = 0;
    let calls = 0;
    const original = childProcess.execFileSync;
    const replacement = ((...args: unknown[]) => {
      calls++;
      const options = args[2] as { env?: { THREADPACK_REGISTRY_ACL_PATH?: string }; timeout?: number; stdio?: unknown };
      assert.equal(options.timeout, 5000, 'The production subprocess bound must stay unchanged.');
      assert.equal(options.stdio, 'pipe', 'Raw PowerShell stderr must remain captured.');
      if (options.env?.THREADPACK_REGISTRY_ACL_PATH?.endsWith('.tmp')) {
        protections++;
        throw Object.assign(new Error(hiddenOutput), { code: 'ETIMEDOUT', status: null, stdout: hiddenOutput, stderr: hiddenOutput });
      }
      return JSON.stringify({ secure: true, ownerMatches: true, currentUserHasFullControl: true, unexpectedRuleCount: 0 });
    }) as typeof original;
    const method = mock.method(childProcess, 'execFileSync', replacement);
    syncBuiltinESMExports();
    try {
      await assert.rejects(issueMcpClient({ registryPath: join(directory, 'registry.json'),
        id: 'timeout-client', projectId: 'timeout-project', allowCandidateUpdates: false, allowTaskCoordination: false }), error => {
        assert.ok(error instanceof Error);
        assert.match(error.message, /timed out after 5000 ms/);
        assert.ok(!error.message.includes(hiddenOutput));
        return true;
      });
      assert.equal(protections, 1);
      assert.ok(calls >= 2);
      assert.deepEqual(await readdir(directory), []);
    } finally {
      method.mock.restore();
      syncBuiltinESMExports();
    }
  });
});
