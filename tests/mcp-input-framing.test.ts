import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { build } from 'esbuild';
import { MAX_MCP_INPUT_BYTES } from '../cli/mcp-input-framer';

interface RpcResponse {
  jsonrpc: string;
  id: number | string | null;
  result?: { protocolVersion?: string; tools?: Array<{ name: string }> };
  error?: { code: number; message: string };
}

let folder = '';
let cli: string;

before(async () => {
  folder = await mkdtemp(join(tmpdir(), 'threadpack-mcp-input-framing-'));
  cli = join(folder, 'threadpack.mjs');
  await build({ entryPoints: ['cli/index.ts'], outfile: cli, bundle: true, platform: 'node', format: 'esm', target: 'node20',
    define: { __THREADPACK_VERSION__: JSON.stringify('input-framing-test') }, legalComments: 'none' });
});
after(async () => {
  if (!folder) return;
  const target = resolve(folder);
  assert.equal(dirname(target), resolve(tmpdir()));
  assert.ok(basename(target).startsWith('threadpack-mcp-input-framing-'));
  await rm(target, { recursive: true, force: true });
});

function deadline<T>(operation: Promise<T>, label: string, timeoutMs = 8_000): Promise<T> {
  return new Promise((resolveResult, rejectResult) => {
    const timer = setTimeout(() => rejectResult(new Error('Timed out: ' + label)), timeoutMs);
    operation.then(value => { clearTimeout(timer); resolveResult(value); },
      cause => { clearTimeout(timer); rejectResult(cause); });
  });
}

async function fixture(name: string) {
  const processFolder = await mkdtemp(join(folder, name + '-'));
  const backupPath = join(processFolder, 'backup.jsonl');
  const inboxPath = join(processFolder, 'inbox.jsonl');
  const backup = Buffer.from(JSON.stringify({
    type: 'threadpack_project', version: 7, projectId: 'synthetic-input-framing-' + name, createdAt: 1,
    project: { name: 'Synthetic framing project', summary: '', importantNotes: '', createdAt: 1, updatedAt: 1 },
    sessionCount: 0, revisionCount: 0, factCount: 0, updateCount: 0, claimCount: 0,
  }) + '\n');
  const inbox = Buffer.from('\n');
  await writeFile(backupPath, backup);
  await writeFile(inboxPath, inbox);
  return { processFolder, backupPath, inboxPath, backup, inbox };
}

function startMcp(paths: { backupPath: string; inboxPath: string }) {
  const child = spawn(process.execPath, [cli, 'mcp', '--backup', paths.backupPath,
    '--inbox', paths.inboxPath, '--read-only'], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  const responses: RpcResponse[] = [];
  const listeners = new Set<() => void>();
  let pending = '';
  let stdout = '';
  let stderr = '';
  let failure: Error | undefined;
  let hasClosed = false;
  const notify = () => { for (const listener of listeners) listener(); };
  child.stdout.setEncoding('utf8').on('data', (value: string) => {
    stdout += value;
    pending += value;
    let newline = pending.indexOf('\n');
    while (newline >= 0) {
      const line = pending.slice(0, newline);
      pending = pending.slice(newline + 1);
      try { responses.push(JSON.parse(line) as RpcResponse); }
      catch { failure = new Error('The CLI emitted a non-JSON stdout line.'); }
      newline = pending.indexOf('\n');
    }
    notify();
  });
  child.stderr.setEncoding('utf8').on('data', (value: string) => { stderr += value; });
  child.once('error', cause => { failure = cause; notify(); });
  child.stdin.on('error', cause => { failure = cause; notify(); });
  const closed = new Promise<number | null>(resolveClosed => {
    child.once('close', code => { hasClosed = true; resolveClosed(code); notify(); });
  });
  return {
    responses,
    output: () => ({ stdout, stderr, pending }),
    pauseOutput: () => child.stdout.pause(),
    resumeOutput: () => child.stdout.resume(),
    write: (value: string | Buffer) => deadline(new Promise<void>((resolveWrite, rejectWrite) => {
      child.stdin.write(value, cause => { if (cause) rejectWrite(cause); else resolveWrite(); });
    }), 'writing synthetic MCP input'),
    untilCount: async (count: number) => {
      let check!: () => void;
      try {
        await deadline(new Promise<void>((resolveCount, rejectCount) => {
          check = () => {
            if (failure) rejectCount(failure);
            else if (responses.length >= count) resolveCount();
            else if (hasClosed) rejectCount(new Error('CLI closed before response ' + count + ': ' + stderr));
          };
          listeners.add(check);
          check();
        }), 'receiving MCP response ' + count + ' before any further input');
      } finally { listeners.delete(check); }
    },
    end: async () => {
      child.stdin.end();
      const code = await deadline(closed, 'MCP process exit');
      if (failure) throw failure;
      return code;
    },
    stop: async () => {
      if (!hasClosed) child.kill();
      await deadline(closed, 'MCP cleanup', 5_000);
    },
  };
}

async function assertUnchanged(paths: Awaited<ReturnType<typeof fixture>>) {
  assert.deepEqual(await readFile(paths.backupPath), paths.backup);
  assert.deepEqual(await readFile(paths.inboxPath), paths.inbox);
  assert.deepEqual((await readdir(paths.processFolder)).sort(), ['backup.jsonl', 'inbox.jsonl']);
}

const ping = (id: string | number | null) => JSON.stringify({ jsonrpc: '2.0', id, method: 'ping' });
const oversizedResponse = { jsonrpc: '2.0', id: null,
  error: { code: -32600, message: 'Request is too large.' } };

test('real MCP stdio rejects oversized unfinished UTF-8 frames once and resumes after LF', { timeout: 25_000 }, async () => {
  const paths = await fixture('oversized');
  const server = startMcp(paths);
  try {
    const unicode = Buffer.from('中'.repeat(Math.floor(MAX_MCP_INPUT_BYTES / 3)));
    await server.write(unicode);
    await server.write(Buffer.alloc(MAX_MCP_INPUT_BYTES - unicode.length + 1, 0x20));
    await server.untilCount(1);
    assert.deepEqual(server.responses, [oversizedResponse]);
    await server.write(ping('discarded-tail') + '\n');
    await server.write(Buffer.alloc(MAX_MCP_INPUT_BYTES + 1, 0x20));
    await server.untilCount(2);
    assert.deepEqual(server.responses, [oversizedResponse, oversizedResponse]);
    await server.write('\n' + ping('recovered') + '\n');
    await server.untilCount(3);
    assert.equal(await server.end(), 0);
    assert.deepEqual(server.responses, [oversizedResponse, oversizedResponse,
      { jsonrpc: '2.0', id: 'recovered', result: {} }]);
    assert.equal(server.output().pending, '');
    assert.equal(server.output().stderr, '');
    assert.equal(server.output().stdout.includes('discarded-tail'), false);
    await assertUnchanged(paths);
  } finally { await server.stop(); }
});
test('real MCP stdio preserves split UTF-8, CRLF, notifications and final unterminated requests', { timeout: 20_000 }, async () => {
  const paths = await fixture('normal');
  const server = startMcp(paths);
  try {
    const initialize = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {
      protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'synthetic-framing', version: '1' },
    } });
    const input = Buffer.from('\r\n \t\n' + initialize + '\r\n' +
      JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n' +
      ping('中文🙂') + '\n' +
      JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/list' }) + '\r\n' + ping(4));
    const split = input.indexOf(Buffer.from('中')) + 1;
    assert.ok(split > 1);
    await server.write(input.subarray(0, split));
    await server.untilCount(1);
    await server.write(input.subarray(split, split + 1));
    await server.write(input.subarray(split + 1));
    assert.equal(await server.end(), 0);
    assert.deepEqual(server.responses.map(response => response.id), [1, '中文🙂', 3, 4]);
    assert.equal(server.responses[0].result?.protocolVersion, '2024-11-05');
    assert.deepEqual(server.responses[1], { jsonrpc: '2.0', id: '中文🙂', result: {} });
    const tools = server.responses[2].result?.tools?.map(tool => tool.name);
    assert.ok(tools?.includes('threadpack_project_context'));
    assert.ok(tools?.includes('threadpack_project_task_context'));
    assert.equal(tools?.includes('threadpack_project_submit_update'), false);
    assert.equal(tools?.includes('threadpack_project_claim_task'), false);
    assert.deepEqual(server.responses[3], { jsonrpc: '2.0', id: 4, result: {} });
    assert.equal(server.output().pending, '');
    assert.equal(server.output().stderr, '');
    await assertUnchanged(paths);
  } finally { await server.stop(); }
});
test('real MCP stdio rejects invalid envelopes and JSON without crashing or granting writes', { timeout: 20_000 }, async () => {
  const paths = await fixture('invalid');
  const server = startMcp(paths);
  try {
    const invalid = [
      null, true, false, 0, 'invalid', [], [{ jsonrpc: '2.0', id: 1, method: 'ping' }], {},
      { jsonrpc: '1.0', id: 'wrong-version', method: 'ping' },
      { jsonrpc: '2.0', id: 'wrong-method', method: null },
      ...[{}, [], true, false].map(id => ({ jsonrpc: '2.0', id, method: 'ping' })),
      ...[null, 'invalid', 0, true].map(params => ({ jsonrpc: '2.0', id: 'wrong-params', method: 'ping', params })),
    ];
    const input = invalid.map(value => JSON.stringify(value)).concat([
      '{"jsonrpc":"2.0","id":1e400,"method":"ping"}',
      '{"jsonrpc":', ping(0), ping(null),
      JSON.stringify({ jsonrpc: '2.0', id: 'array-params', method: 'ping', params: [] }),
      JSON.stringify({ jsonrpc: '2.0', id: 'write-denied', method: 'tools/call',
        params: { name: 'threadpack_project_submit_update', arguments: {} } }),
      ping('recovered'),
    ]).join('\n') + '\n';
    await server.write(input);
    assert.equal(await server.end(), 0);
    const invalidResponses = server.responses.slice(0, invalid.length + 1);
    assert.equal(invalidResponses.length, invalid.length + 1);
    assert.ok(invalidResponses.every(response => response.error?.code === -32600));
    assert.deepEqual(invalidResponses.map(response => response.id), [
      ...Array(8).fill(null), 'wrong-version', 'wrong-method', ...Array(4).fill(null), ...Array(4).fill('wrong-params'), null,
    ]);
    assert.deepEqual(server.responses.slice(invalid.length + 1), [
      { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Invalid JSON.' } },
      { jsonrpc: '2.0', id: 0, result: {} }, { jsonrpc: '2.0', id: null, result: {} },
      { jsonrpc: '2.0', id: 'array-params', result: {} },
      { jsonrpc: '2.0', id: 'write-denied', error: { code: -32000, message: 'ThreadPack could not read the authorized project context.' } },
      { jsonrpc: '2.0', id: 'recovered', result: {} },
    ]);
    assert.match(server.output().stderr, /no candidate update permission/);
    assert.equal(server.output().pending, '');
    await assertUnchanged(paths);
  } finally { await server.stop(); }
});

test('real MCP stdio resumes ordered replies after a paused client creates output backpressure', { timeout: 25_000 }, async () => {
  const paths = await fixture('backpressure');
  const server = startMcp(paths);
  const count = 4_000;
  try {
    server.pauseOutput();
    await server.write(Array.from({ length: count }, (_, id) => ping(id) + '\n').join(''));
    await new Promise<void>(resolveWait => setTimeout(resolveWait, 200));
    server.resumeOutput();
    await server.untilCount(count);
    assert.equal(await server.end(), 0);
    assert.deepEqual(server.responses.map(response => response.id), Array.from({ length: count }, (_, id) => id));
    assert.equal(server.output().pending, '');
    assert.equal(server.output().stderr, '');
    await assertUnchanged(paths);
  } finally { await server.stop(); }
});
