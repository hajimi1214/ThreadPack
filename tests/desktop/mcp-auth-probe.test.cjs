const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { PassThrough } = require('node:stream');
const { runDesktopMcpAuthProbe } = require('../../desktop/mcp-auth-probe.cjs');

const testRoot = path.resolve(process.env.THREADPACK_TEST_TEMP_ROOT || os.tmpdir());
const fixtures = [];
const genericError = 'The desktop MCP authentication check could not be completed.';
const allowedCodes = [
  'TP-MCP-PROBE-ARGUMENTS',
  'TP-MCP-PROBE-LAUNCHER',
  'TP-MCP-PROBE-PERMISSIONS',
  'TP-MCP-PROBE-SNAPSHOT',
  'TP-MCP-PROBE-PROTOCOL',
  'TP-MCP-PROBE-CONTINUATION',
  'TP-MCP-PROBE-REGISTRY',
];

test.after(async () => {
  for (const directory of fixtures) {
    assert.equal(path.dirname(directory), testRoot);
    assert.ok(path.basename(directory).startsWith('threadpack-mcp-auth-probe-'));
    await fs.rm(directory, { recursive: true, force: true });
  }
});

async function createFixture() {
  await fs.mkdir(testRoot, { recursive: true });
  const directory = await fs.mkdtemp(path.join(testRoot, 'threadpack-mcp-auth-probe-'));
  fixtures.push(directory);
  const trustedLauncherPath = path.join(directory, 'trusted-launcher.ps1');
  const launcherPath = path.join(directory, 'user-launcher.ps1');
  const launcherBytes = Buffer.from('trusted launcher fixture', 'utf8');
  await fs.writeFile(trustedLauncherPath, launcherBytes);
  await fs.writeFile(launcherPath, launcherBytes);
  return {
    executablePath: process.execPath,
    serverPath: path.join(directory, 'threadpack.mjs'),
    trustedLauncherPath,
    launcherPath,
    credentialPath: path.join(directory, 'credential.dpapi'),
    registryPath: path.join(directory, 'clients.json'),
    backupPath: path.join(directory, 'project.jsonl'),
    projectId: 'project:one',
    clientId: 'workbuddy',
    clientTokenEnvironment: 'THREADPACK_WORKBUDDY_TOKEN',
    allowCandidateUpdates: true,
    allowTaskCoordination: false,
    previousSourceVersion: 'b'.repeat(64),
    requireSourceChange: true,
    expectedConfirmedFactId: 'fact-confirmed-1',
    timeoutMs: 5_000,
  };
}

function createChild(stderrOutput) {
  const child = new EventEmitter();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  child.exitCode = null;
  child.killed = false;
  child.kill = () => {
    child.killed = true;
    child.exitCode = 1;
    child.emit('close', 1, null);
    return true;
  };

  let stdoutEnded = false;
  let stderrEnded = false;
  const closeWhenStreamsEnd = () => {
    if (!stdoutEnded || !stderrEnded) return;
    child.exitCode = 1;
    child.emit('close', 1, null);
  };
  child.stdout.once('end', () => {
    stdoutEnded = true;
    closeWhenStreamsEnd();
  });
  child.stderr.once('end', () => {
    stderrEnded = true;
    closeWhenStreamsEnd();
  });
  queueMicrotask(() => {
    child.stderr.end(stderrOutput);
    child.stdout.end();
  });
  return child;
}

async function runFailure(stderrForOptions) {
  const options = await createFixture();
  const stderrOutput = typeof stderrForOptions === 'function'
    ? stderrForOptions(options)
    : stderrForOptions;
  let child;
  let observedError;
  await assert.rejects(runDesktopMcpAuthProbe({
    ...options,
    spawnProcess() {
      child = createChild(stderrOutput);
      return child;
    },
  }), error => {
    observedError = error;
    return true;
  });
  assert.ok(child.stderr instanceof PassThrough);
  return observedError.message;
}

for (const code of allowedCodes) {
  test(`desktop auth probe surfaces only the allow-listed ${code} code`, async () => {
    assert.equal(await runFailure(`child diagnostic: ${code}: private detail`), `${genericError} (${code})`);
  });
}

test('desktop auth probe hides arbitrary stderr paths and tokens', async () => {
  const token = 'PRIVATE_STDERR_TOKEN_SENTINEL';
  const message = await runFailure(options => `failed at ${options.backupPath}; token=${token}`);
  assert.equal(message, genericError);
});

test('desktop auth probe hides multiple allow-listed stderr codes', async () => {
  const message = await runFailure('TP-MCP-PROBE-ARGUMENTS TP-MCP-PROBE-LAUNCHER');
  assert.equal(message, genericError);
});

test('desktop auth probe hides an injected stderr code beside an allow-listed code', async () => {
  const message = await runFailure('TP-MCP-PROBE-ARGUMENTS TP-MCP-PROBE-INJECTED');
  assert.equal(message, genericError);
});

test('desktop auth probe hides all stderr when the byte cap is exceeded', async () => {
  const token = 'PRIVATE_OVERFLOW_TOKEN_SENTINEL';
  const message = await runFailure(options =>
    `TP-MCP-PROBE-ARGUMENTS ${'x'.repeat(4 * 1024)} ${options.backupPath} ${token}`);
  assert.equal(message, genericError);
});
