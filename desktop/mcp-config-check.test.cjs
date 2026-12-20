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
    timeoutMs: 1000,
    spawnProcess: (executable, args, options) => {
      invocation = { executable, args, options };
      return createChildProcess({ status: 'ready', clientConfig: {
        format: 'json', state: 'protected', entryState: 'arguments-match',
        commandPresent: true, embeddedToken: true, readyForCurrentProcess: true,
        backupPath: 'PRIVATE_BACKUP', configPath: 'PRIVATE_CONFIG', token: 'PRIVATE_TOKEN',
      } });
    },
  });

  assert.equal(invocation.executable, 'ThreadPack.exe');
  assert.deepEqual(invocation.args, ['mcp-server-cli.mjs', '--backup', 'private-backup.jsonl', '--project-id', 'config-check-project',
    '--read-only', '--check', '--client-config', 'private-client-config.json']);
  assert.equal(invocation.options.env.THREADPACK_CLIENT_TOKEN, undefined);
  assert.deepEqual(receipt, {
    status: 'ready', format: 'json', state: 'protected', entryState: 'arguments-match',
    commandPresent: true, embeddedToken: true, readyForCurrentProcess: true,
  });
  assert.equal(JSON.stringify(receipt).includes('PRIVATE_'), false);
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
