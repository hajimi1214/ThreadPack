const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const test = require('node:test');
const { runDesktopMcpConfigCheck } = require('./mcp-config-check.cjs');

function createChildProcess(output, exitCode = 0) {
  const child = new EventEmitter();
  child.stdin = new PassThrough();
  child.stdout = new PassThrough();
  child.killed = false;
  child.kill = () => { child.killed = true; return true; };
  setImmediate(() => {
    child.stdout.once('end', () => child.emit('close', exitCode));
    child.stdout.end(JSON.stringify(output));
  });
  return child;
}

test('desktop client-config checker invokes the bundled MCP and returns an allowlisted receipt', async () => {
  let invocation;
  const receipt = await runDesktopMcpConfigCheck({
    executablePath: 'ThreadPack.exe',
    serverPath: 'mcp-server-cli.mjs',
    backupPath: 'private-backup.jsonl',
    projectId: 'config-check-project',
    configPath: 'private-client-config.json',
    connectionLogPath: 'private-connection-log.jsonl',
    timeoutMs: 1000,
    spawnProcess: (executable, args, options) => {
      invocation = { executable, args, options };
      return createChildProcess({ status: 'ready', clientConfig: {
        format: 'json', state: 'protected', entryState: 'arguments-match',
        commandPresent: true, embeddedToken: true, readyForCurrentProcess: true,
        backupPath: 'PRIVATE_BACKUP', configPath: 'PRIVATE_CONFIG', token: 'PRIVATE_TOKEN',
      }, connectionLog: { state: 'ready', bytes: 300, observation: {
        lastObservedAt: '2026-12-23T10:00:00.000Z', clientName: 'WorkBuddy', clientVersion: '5.11.3',
        protocolVersion: '2024-11-05', declaredCapabilities: ['tools', 'resources'],
        methods: ['initialize', 'tools/call'], toolNames: ['threadpack_project_context'],
      } } });
    },
  });

  assert.equal(invocation.executable, 'ThreadPack.exe');
  assert.deepEqual(invocation.args, ['mcp-server-cli.mjs', '--backup', 'private-backup.jsonl', '--project-id', 'config-check-project',
    '--read-only', '--check', '--connection-log', 'private-connection-log.jsonl', '--client-config', 'private-client-config.json']);
  assert.equal(invocation.options.env.THREADPACK_CLIENT_TOKEN, undefined);
  assert.deepEqual(receipt, {
    status: 'ready', format: 'json', state: 'protected', entryState: 'arguments-match',
    commandPresent: true, embeddedToken: true, readyForCurrentProcess: true,
    connectionLog: { state: 'ready', bytes: 300, observation: {
      lastObservedAt: '2026-12-23T10:00:00.000Z', clientName: 'WorkBuddy', clientVersion: '5.11.3',
      protocolVersion: '2024-11-05', declaredCapabilities: ['tools', 'resources'],
      methods: ['initialize', 'tools/call'], toolNames: ['threadpack_project_context'],
    } },
  });
  assert.equal(JSON.stringify(receipt).includes('PRIVATE_'), false);
});

test('desktop client-config checker rejects malformed connection observations', async () => {
  await assert.rejects(runDesktopMcpConfigCheck({
    executablePath: 'ThreadPack.exe', serverPath: 'mcp-server-cli.mjs', backupPath: 'private-backup.jsonl',
    projectId: 'config-check-project', connectionLogPath: 'private-connection-log.jsonl', timeoutMs: 1000,
    spawnProcess: () => createChildProcess({ status: 'ready', clientConfig: { format: 'unknown', state: 'not-configured',
      entryState: 'not-inspected', commandPresent: false, embeddedToken: false, readyForCurrentProcess: false },
    connectionLog: { state: 'ready', bytes: 1, observation: { lastObservedAt: 'invalid', clientName: 'WorkBuddy',
      clientVersion: null, protocolVersion: null, declaredCapabilities: [], methods: [], toolNames: [] } } }),
  }), /invalid receipt/);
});

test('desktop client-config checker can inspect only a connection log without opening a config picker', async () => {
  let invocation;
  const receipt = await runDesktopMcpConfigCheck({
    executablePath: 'ThreadPack.exe', serverPath: 'mcp-server-cli.mjs', backupPath: 'private-backup.jsonl',
    projectId: 'config-check-project', connectionLogPath: 'private-connection-log.jsonl', timeoutMs: 1000,
    spawnProcess: (executable, args) => {
      invocation = { executable, args };
      return createChildProcess({ status: 'ready', clientConfig: { state: 'not-configured', format: 'unknown',
        entryState: 'not-inspected', commandPresent: false, embeddedToken: false, readyForCurrentProcess: false },
      connectionLog: { state: 'new', bytes: 0 } });
    },
  });
  assert.deepEqual(invocation.args, ['mcp-server-cli.mjs', '--backup', 'private-backup.jsonl', '--project-id', 'config-check-project',
    '--read-only', '--check', '--connection-log', 'private-connection-log.jsonl']);
  assert.deepEqual(receipt.connectionLog, { state: 'new', bytes: 0, observation: null });
});

test('desktop client-config checker hides subprocess output on failure', async () => {
  await assert.rejects(runDesktopMcpConfigCheck({
    executablePath: 'ThreadPack.exe', serverPath: 'mcp-server-cli.mjs', backupPath: 'private-backup.jsonl',
    projectId: 'config-check-project', configPath: 'private-client-config.json', timeoutMs: 1000,
    spawnProcess: () => createChildProcess({ secret: 'PRIVATE_STDOUT_TOKEN' }, 1),
  }), error => {
    assert.equal(error.message.includes('PRIVATE_STDOUT_TOKEN'), false);
    assert.equal(error.message, 'The packaged MCP configuration check failed.');
    return true;
  });
});
