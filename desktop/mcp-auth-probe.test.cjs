const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { PassThrough } = require('node:stream');
const { runDesktopMcpAuthProbe } = require('./mcp-auth-probe.cjs');

const testRoot = path.resolve(process.env.THREADPACK_TEST_TEMP_ROOT || os.tmpdir());
const fixtures = [];
const genericError = 'The desktop MCP authentication check could not be completed.';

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

function receiptFor(options) {
  return {
    status: 'ready',
    transport: 'stdio',
    projectId: options.projectId,
    candidateUpdates: options.allowCandidateUpdates,
    taskCoordination: options.allowTaskCoordination,
    sourceVersion: 'a'.repeat(64),
    previousSourceVersion: options.previousSourceVersion,
    sourceChanged: true,
    expectedConfirmedFactId: options.expectedConfirmedFactId,
    expectedConfirmed: true,
    expectedTaskAvailable: options.expectedTaskId ? true : null,
    expectedTaskFingerprints: options.expectedTaskId ? {
      messageFingerprint: 'b'.repeat(64), revisionFingerprint: 'c'.repeat(64), quoteFingerprint: 'd'.repeat(64),
    } : null,
    localClientPrincipalAuthenticated: true,
    externalClientIdentityVerified: false,
  };
}

function createChild(output, exitCode = 0, stderrOutput = '') {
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
  const closeChild = () => {
    if (!stdoutEnded || !stderrEnded) return;
    child.exitCode = exitCode;
    child.emit('close', exitCode, null);
  };
  queueMicrotask(() => {
    child.stdout.once('end', () => { stdoutEnded = true; closeChild(); });
    child.stderr.once('end', () => { stderrEnded = true; closeChild(); });
    child.stdout.end(output);
    child.stderr.end(stderrOutput);
  });
  return child;
}

test('desktop auth probe verifies launcher bytes and returns only a sanitized receipt', async () => {
  const options = await createFixture();
  options.expectedTaskId = 'task-1';
  options.requireOwnedTaskClaim = true;
  const token = 'PRIVATE_TOKEN_SENTINEL';
  const priorToken = process.env[options.clientTokenEnvironment];
  process.env[options.clientTokenEnvironment] = token;
  let spawned;
  try {
    const receipt = await runDesktopMcpAuthProbe({
      ...options,
      spawnProcess(executablePath, arguments_, spawnOptions) {
        spawned = { executablePath, arguments_, spawnOptions };
        return createChild(JSON.stringify(receiptFor(options)));
      },
    });
    assert.deepEqual(spawned, {
      executablePath: options.executablePath,
      arguments_: [
        options.serverPath, 'mcp-client', 'probe',
        '--launcher', options.launcherPath,
        '--credential', options.credentialPath,
        '--registry', options.registryPath,
        '--backup', options.backupPath,
        '--project-id', options.projectId,
        '--id', options.clientId,
        '--client-token-env', options.clientTokenEnvironment,
        '--allow-candidate-updates',
        '--previous-source-version', options.previousSourceVersion,
        '--require-source-change',
        '--expected-confirmed-fact-id', options.expectedConfirmedFactId,
        '--expected-task-id', options.expectedTaskId,
        '--require-owned-task-claim',
        '--timeout-ms', String(options.timeoutMs),
      ],
      spawnOptions: {
        env: spawned.spawnOptions.env,
        shell: false,
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      },
    });
    assert.deepEqual(Object.keys(spawned.spawnOptions.env).sort(),
      Object.keys(spawned.spawnOptions.env).filter(name => ['ELECTRON_RUN_AS_NODE', 'PATH', 'SystemRoot', 'TEMP', 'TMP'].includes(name)).sort());
    assert.equal(spawned.spawnOptions.env.ELECTRON_RUN_AS_NODE, '1');
    assert.equal(spawned.spawnOptions.env[options.clientTokenEnvironment], undefined);
    assert.equal(JSON.stringify(spawned.spawnOptions.env).includes(token), false);
    assert.deepEqual(receipt, {
      status: 'ready',
      projectId: options.projectId,
      sourceVersion: 'a'.repeat(64),
      sourceChanged: true,
      expectedConfirmed: true,
      expectedTaskAvailable: true,
      expectedTaskFingerprints: {
        messageFingerprint: 'b'.repeat(64), revisionFingerprint: 'c'.repeat(64), quoteFingerprint: 'd'.repeat(64),
      },
      localClientPrincipalAuthenticated: true,
      externalClientIdentityVerified: false,
      permissions: { candidateUpdates: true, taskCoordination: false },
    });
    assert.equal(JSON.stringify(receipt).includes(options.backupPath), false);
    assert.equal(JSON.stringify(receipt).includes(token), false);
    assert.equal(JSON.stringify(receipt).includes('facts'), false);
  } finally {
    if (priorToken === undefined) delete process.env[options.clientTokenEnvironment];
    else process.env[options.clientTokenEnvironment] = priorToken;
  }
});

test('desktop auth probe rejects a launcher hash mismatch before spawning', async () => {
  const options = await createFixture();
  await fs.writeFile(options.launcherPath, 'changed launcher fixture', 'utf8');
  let spawnCalled = false;
  await assert.rejects(runDesktopMcpAuthProbe({
    ...options,
    spawnProcess() {
      spawnCalled = true;
      throw new Error('A mismatched launcher reached process launch.');
    },
  }), error => error.message === genericError);
  assert.equal(spawnCalled, false);
});

test('desktop auth probe rejects malformed task fingerprints from the child receipt', async () => {
  const options = await createFixture();
  options.expectedTaskId = 'task-1';
  await assert.rejects(runDesktopMcpAuthProbe({
    ...options,
    spawnProcess() {
      const receipt = receiptFor(options);
      receipt.expectedTaskFingerprints.messageFingerprint = 'not-a-sha256';
      return createChild(JSON.stringify(receipt));
    },
  }), error => error.message === genericError);
});

test('desktop auth probe returns a generic error without leaking process errors or secrets', async () => {
  const options = await createFixture();
  const privateValue = 'PRIVATE_FAILURE_TOKEN_SENTINEL';
  await assert.rejects(runDesktopMcpAuthProbe({
    ...options,
    spawnProcess() {
      throw new Error(`${privateValue} ${options.backupPath}`);
    },
  }), error => {
    assert.equal(error.message, genericError);
    assert.equal(error.message.includes(privateValue), false);
    assert.equal(error.message.includes(options.backupPath), false);
    return true;
  });
});

test('desktop auth probe rejects an oversized launcher before spawning', async () => {
  const options = await createFixture();
  await fs.writeFile(options.launcherPath, Buffer.alloc(128 * 1024 + 1, 65));
  let spawned = false;
  await assert.rejects(runDesktopMcpAuthProbe({
    ...options,
    spawnProcess() { spawned = true; return createChild(''); },
  }), error => error.message === genericError);
  assert.equal(spawned, false);
});

test('desktop auth probe rejects stdout larger than 64 KiB and terminates the child', async () => {
  const options = await createFixture();
  let child;
  await assert.rejects(runDesktopMcpAuthProbe({
    ...options,
    spawnProcess() {
      child = createChild('x'.repeat(64 * 1024 + 1));
      return child;
    },
  }), error => error.message === genericError);
  assert.equal(child.killed, true);
});
