import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, resolve, sep } from 'node:path';
import { after, before, test } from 'node:test';
import { frameMcpInput, MAX_MCP_INPUT_CODE_UNITS } from '../cli/mcp-input-framer';
import type { McpInputFrame } from '../cli/mcp-input-framer';

// The coordinator builds this artifact once. These tests never build or mock it.
const cli = resolve('dist-cli/threadpack.mjs');
const fixtureTime = 1_780_000_000_000;
let folder = '';

interface RpcResponse {
  jsonrpc: string;
  id: number | string | null;
  result?: { protocolVersion?: string; tools?: Array<{ name: string }> };
  error?: { code: number; message: string };
}

before(async () => { folder = await mkdtemp(join(tmpdir(), 'threadpack-mcp-input-framing-')); });
after(async () => {
  const target = resolve(folder);
  assert.ok(target.startsWith(resolve(tmpdir()) + sep), 'Cleanup stays in the temporary fixture directory.');
  assert.ok(basename(target).startsWith('threadpack-mcp-input-framing-'));
  await rm(target, { recursive: true, force: true });
});

async function* chunks(values: string[]) { yield* values; }

async function collect(values: string[], limit: number): Promise<McpInputFrame[]> {
  const frames: McpInputFrame[] = [];
  for await (const frame of frameMcpInput(chunks(values), limit)) frames.push(frame);
  return frames;
}

function deadline<T>(operation: Promise<T>, label: string, timeoutMs = 8_000): Promise<T> {
  return new Promise((resolveResult, rejectResult) => {
    const timer = setTimeout(() => rejectResult(new Error(`Timed out: ${label}`)), timeoutMs);
    operation.then(value => { clearTimeout(timer); resolveResult(value); },
      cause => { clearTimeout(timer); rejectResult(cause); });
  });
}

async function fixture(name: string) {
  const processFolder = await mkdtemp(join(folder, `${name}-`));
  const backupPath = join(processFolder, 'backup.jsonl');
  const inboxPath = join(processFolder, 'inbox.jsonl');
  const backup = Buffer.from(JSON.stringify({
    type: 'threadpack_project', version: 7, projectId: `synthetic-input-framing-${name}`,
    createdAt: fixtureTime,
    project: { name: 'Synthetic framing project', summary: '', importantNotes: '',
      createdAt: fixtureTime, updatedAt: fixtureTime },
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
            else if (hasClosed) rejectCount(new Error(`CLI closed before response ${count}: ${stderr}`));
          };
          listeners.add(check);
          check();
        }), `receiving MCP response ${count} before any further input`);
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

const ping = (id: string | number) => JSON.stringify({ jsonrpc: '2.0', id, method: 'ping' });
const oversizedResponse = { jsonrpc: '2.0', id: null,
  error: { code: -32600, message: 'Request is too large.' } };

test('raw frame limits cover boundaries, decoded Unicode, immediate rejection and whole-tail discard', async () => {
  assert.deepEqual(await collect([], 8), []);
  assert.deepEqual(await collect(['', '\n', 'a\r', '\n', '1234', '5678\n', '恢复\ud83d', '\ude42'], 8), [
    { type: 'line', line: '' }, { type: 'line', line: 'a\r' },
    { type: 'line', line: '12345678' }, { type: 'line', line: '恢复🙂' },
  ]);
  assert.deepEqual(await collect(['12345678\r\nOK'], 8), [
    { type: 'oversized' }, { type: 'line', line: 'OK' },
  ], 'CR counts toward the raw limit, while LF does not.');
  assert.deepEqual(await collect([' '.repeat(100_000), 'discarded without LF'], 8), [
    { type: 'oversized' },
  ], 'Large whitespace and its EOF tail cause one rejection.');
  let pulled = 0;
  async function* delayedTail() {
    for (const part of ['1234', '5678', '9', `${ping('never-a-new-frame')}\n`, 'OK\n']) {
      pulled++;
      yield part;
    }
  }
  const stream = frameMcpInput(delayedTail(), 8);
  assert.deepEqual(await stream.next(), { value: { type: 'oversized' }, done: false });
  assert.equal(pulled, 3, 'The error is yielded before requesting the delimiter or discarded tail.');
  assert.deepEqual(await stream.next(), { value: { type: 'line', line: 'OK' }, done: false });
  assert.deepEqual(await stream.next(), { value: undefined, done: true });
  await assert.rejects(frameMcpInput(chunks([]), 0).next(), RangeError);
});

test('real stdio rejects oversized unfinished frames once and resumes only after their delimiters', { timeout: 25_000 }, async () => {
  const paths = await fixture('oversized');
  const server = startMcp(paths);
  try {
    await server.write(' '.repeat(MAX_MCP_INPUT_CODE_UNITS));
    await server.write(' ');
    await server.untilCount(1);
    assert.deepEqual(server.responses, [oversizedResponse], 'Raw whitespace is rejected before sending any LF.');
    await server.write(`${ping('discarded-tail')}\n`);
    await server.write('x'.repeat(MAX_MCP_INPUT_CODE_UNITS + 1));
    await server.untilCount(2);
    assert.deepEqual(server.responses, [oversizedResponse, oversizedResponse]);
    await server.write(`\n${ping('recovered')}\n`);
    await server.untilCount(3);
    assert.equal(await server.end(), 0);
    assert.deepEqual(server.responses, [oversizedResponse, oversizedResponse,
      { jsonrpc: '2.0', id: 'recovered', result: {} }]);
    assert.equal(server.output().pending, '', 'Every response is a complete JSONL frame.');
    assert.equal(server.output().stdout.includes('discarded-tail'), false);
    assert.deepEqual(await readFile(paths.backupPath), paths.backup);
    assert.deepEqual(await readFile(paths.inboxPath), paths.inbox);
    assert.deepEqual((await readdir(paths.processFolder)).sort(), ['backup.jsonl', 'inbox.jsonl']);
  } finally { await server.stop(); }
});

test('real stdio preserves multiwrite UTF-8, CRLF, notifications, response order and final unterminated request', { timeout: 20_000 }, async () => {
  const paths = await fixture('normal');
  const server = startMcp(paths);
  try {
    const initialize = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {
      protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'synthetic-framing', version: '1' },
    } });
    const input = Buffer.from(`\r\n \t\n${initialize}\r\n` +
      `${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n` +
      `${ping('中文🙂')}\n` +
      `${JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/list' })}\r\n${ping(4)}`);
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
    assert.ok(server.responses[2].result?.tools?.some(tool => tool.name === 'threadpack_project_context_bounded'));
    assert.deepEqual(server.responses[3], { jsonrpc: '2.0', id: 4, result: {} });
    assert.equal(server.output().pending, '');
    assert.deepEqual(await readFile(paths.backupPath), paths.backup);
    assert.deepEqual(await readFile(paths.inboxPath), paths.inbox);
    assert.deepEqual((await readdir(paths.processFolder)).sort(), ['backup.jsonl', 'inbox.jsonl'],
      'Read-only protocol processing creates no lock or other fixture file.');
  } finally { await server.stop(); }
});
