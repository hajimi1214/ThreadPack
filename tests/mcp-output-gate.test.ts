import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, resolve, sep } from 'node:path';
import { Writable } from 'node:stream';
import { after, before, test } from 'node:test';
import { createMcpOutputGate } from '../cli/mcp-output-gate';
import { MAX_MCP_INPUT_CODE_UNITS } from '../cli/mcp-input-framer';

// The coordinator builds this artifact once. This spec never builds or patches it.
const cli = resolve('dist-cli/threadpack.mjs');
const terminalMessage = 'MCP output transport closed.';
const fixtureTime = 1_780_000_000_000;
let folder = '';

const nextTurn = () => new Promise<void>(resolveTurn => setImmediate(resolveTurn));
function deadline<T>(operation: Promise<T>, label: string, timeoutMs = 8_000): Promise<T> {
  return new Promise((resolveResult, rejectResult) => {
    const timer = setTimeout(() => rejectResult(new Error(`Timed out: ${label}`)), timeoutMs);
    operation.then(value => { clearTimeout(timer); resolveResult(value); },
      cause => { clearTimeout(timer); rejectResult(cause); });
  });
}

function controlledOutput(highWaterMark: number, deferredDestroy = false, holdFenceCallback = false) {
  const callbacks: Array<(cause?: Error | null) => void> = [];
  const writes: string[] = [];
  const output = new Writable({ highWaterMark,
    write(value: Buffer, _encoding, callback) {
      writes.push(value.toString('utf8'));
      if (value.length === 0 && !holdFenceCallback) queueMicrotask(callback);
      else callbacks.push(callback);
    },
    destroy(cause, callback) {
      if (deferredDestroy) setImmediate(() => setImmediate(() => callback(cause)));
      else callback(cause);
    },
  });
  return { output, writes, release: (cause?: Error) => {
    const callback = callbacks.shift();
    assert.ok(callback, 'The synthetic consumer has an outstanding real write callback.');
    callback(cause);
  } };
}

function listeners(output: Writable) {
  return { error: output.listenerCount('error'), close: output.listenerCount('close'),
    drain: output.listenerCount('drain') };
}

before(async () => { folder = await mkdtemp(join(tmpdir(), 'threadpack-mcp-output-gate-')); });
after(async () => {
  const target = resolve(folder);
  assert.ok(target.startsWith(resolve(tmpdir()) + sep), 'Cleanup stays inside the dedicated temporary fixture directory.');
  assert.ok(basename(target).startsWith('threadpack-mcp-output-gate-'));
  await rm(target, { recursive: true, force: true });
});

test('real Writable backpressure gates dispatch, handles early drain and fences pending write(true)', { timeout: 10_000 }, async () => {
  const slow = controlledOutput(1);
  const baseline = listeners(slow.output);
  let terminalCalls = 0;
  const gate = createMcpOutputGate(slow.output, () => { terminalCalls++; });
  const dispatched: string[] = [];
  const loop = (async () => {
    for (const frame of ['first', 'second']) {
      gate.assertOpen();
      dispatched.push(frame);
      assert.equal(slow.output.write(frame), false);
      await gate.ready();
    }
    await gate.finish();
  })();
  try {
    await nextTurn();
    assert.deepEqual(dispatched, ['first'], 'The next dispatch remains blocked while the consumer holds its callback.');
    assert.equal(slow.output.writableNeedDrain, true);
    slow.release();
    await nextTurn();
    assert.deepEqual(dispatched, ['first', 'second']);
    assert.equal(slow.output.writableNeedDrain, true);
    slow.release();
    await deadline(loop, 'dispatch resumes after both drains');
    assert.deepEqual(slow.writes, ['first', 'second', '']);
  } finally { gate.dispose(); }
  await nextTurn();
  assert.deepEqual(listeners(slow.output), baseline);
  assert.equal(slow.output.writableEnded, false);
  assert.equal(slow.output.destroyed, false);
  assert.equal(terminalCalls, 0);

  const early = controlledOutput(1);
  const earlyBaseline = listeners(early.output);
  const earlyGate = createMcpOutputGate(early.output, () => { terminalCalls++; });
  try {
    assert.equal(early.output.write('early'), false);
    early.release();
    await nextTurn();
    assert.equal(early.output.writableNeedDrain, false, 'The actual drain occurs before ready is called.');
    await deadline(earlyGate.ready(), 'already-drained output readiness');
    await deadline(earlyGate.finish(), 'already-drained output finish');
  } finally { earlyGate.dispose(); }
  await nextTurn();
  assert.deepEqual(listeners(early.output), earlyBaseline);

  const pending = controlledOutput(64);
  const pendingBaseline = listeners(pending.output);
  const pendingGate = createMcpOutputGate(pending.output, () => { terminalCalls++; });
  try {
    assert.equal(pending.output.write('pending-true'), true);
    await pendingGate.ready();
    let finished = false;
    const finish = pendingGate.finish().then(() => { finished = true; });
    await nextTurn();
    assert.equal(finished, false, 'write(true) may still be in flight; the EOF fence must wait.');
    assert.deepEqual(pending.writes, ['pending-true']);
    pending.release();
    await deadline(finish, 'write callback fence after write(true)');
    assert.deepEqual(pending.writes, ['pending-true', '']);
  } finally { pendingGate.dispose(); }
  await nextTurn();
  assert.deepEqual(listeners(pending.output), pendingBaseline);
  assert.equal(pending.output.writableEnded, false);
  assert.equal(pending.output.destroyed, false);
  assert.equal(terminalCalls, 0);
});

test('output wait deadline terminates never-draining output and a hung finish callback', { timeout: 10_000 }, async () => {
  const neverDrain = controlledOutput(1);
  const neverDrainBaseline = listeners(neverDrain.output);
  let inputStopped = false;
  let terminalCalls = 0;
  const drainGate = createMcpOutputGate(neverDrain.output, () => {
    inputStopped = true;
    terminalCalls++;
  }, 35);
  assert.equal(neverDrain.output.write('blocked'), false);
  await assert.rejects(deadline(drainGate.ready(), 'never-draining output', 2_000),
    { name: 'Error', message: terminalMessage });
  assert.equal(inputStopped, true, 'The service terminal callback stops stdin.');
  assert.equal(neverDrain.output.destroyed, true, 'A drain timeout destroys stdout.');
  assert.equal(terminalCalls, 1);
  assert.equal(listeners(neverDrain.output).error, neverDrainBaseline.error + 1);
  assert.equal(listeners(neverDrain.output).close, neverDrainBaseline.close + 1,
    'Terminal observers remain installed until stdout closes.');
  drainGate.dispose();
  await nextTurn();
  assert.deepEqual(listeners(neverDrain.output), neverDrainBaseline);

  const hungFence = controlledOutput(64, false, true);
  const hungFenceBaseline = listeners(hungFence.output);
  let fenceInputStopped = false;
  const fenceGate = createMcpOutputGate(hungFence.output, () => { fenceInputStopped = true; }, 35);
  assert.equal(hungFence.output.write('before-fence'), true);
  const closed = new Promise<void>(resolveClosed => hungFence.output.once('close', resolveClosed));
  const finish = fenceGate.finish();
  await nextTurn();
  assert.deepEqual(hungFence.writes, ['before-fence']);
  hungFence.release();
  await nextTurn();
  assert.deepEqual(hungFence.writes, ['before-fence', '']);
  assert.equal(hungFence.output.destroyed, false, 'The finish fence remains pending until its deadline.');
  await assert.rejects(deadline(finish, 'hung finish callback', 2_000),
    { name: 'Error', message: terminalMessage });
  assert.equal(fenceInputStopped, true, 'The finish timeout stops stdin through the terminal callback.');
  assert.equal(hungFence.output.destroyed, true, 'A finish callback timeout destroys stdout.');
  assert.equal(listeners(hungFence.output).error, hungFenceBaseline.error + 1);
  assert.equal(listeners(hungFence.output).close, hungFenceBaseline.close + 1,
    'Terminal observers remain installed until stdout closes.');
  fenceGate.dispose();
  await deadline(closed, 'stdout termination after finish timeout');
  await nextTurn();
  assert.deepEqual(listeners(hungFence.output), hungFenceBaseline,
    'Error and close observers remain until stdout terminates, then detach.');
});

test('real Writable error and close reject before or during drain with one safe terminal signal and listener cleanup', { timeout: 10_000 }, async () => {
  const alreadyClosed = controlledOutput(1);
  const wasClosed = new Promise<void>(resolveClosed => alreadyClosed.output.once('close', resolveClosed));
  alreadyClosed.output.destroy();
  await deadline(wasClosed, 'the output closes before gate construction');
  const closedBaseline = listeners(alreadyClosed.output);
  let initialTerminalCalls = 0;
  const closedGate = createMcpOutputGate(alreadyClosed.output, () => { initialTerminalCalls++; });
  assert.equal(initialTerminalCalls, 1, 'Construction observes a terminal output without waiting for an input request or new event.');
  await assert.rejects(closedGate.ready(), { name: 'Error', message: terminalMessage });
  closedGate.dispose();
  await nextTurn();
  assert.deepEqual(listeners(alreadyClosed.output), closedBaseline);

  for (const cause of ['error', 'close'] as const) {
    for (const timing of ['before', 'waiting'] as const) {
      const controlled = controlledOutput(1);
      const baseline = listeners(controlled.output);
      let terminalCalls = 0;
      const gate = createMcpOutputGate(controlled.output, () => { terminalCalls++; });
      const closed = new Promise<void>(resolveClosed => controlled.output.once('close', resolveClosed));
      try {
        const waiting = timing === 'waiting' ? (() => {
          assert.equal(controlled.output.write('blocked'), false);
          return assert.rejects(gate.ready(), { name: 'Error', message: terminalMessage });
        })() : undefined;
        controlled.output.destroy(cause === 'error' ? new Error('synthetic-private-output-detail') : undefined);
        await deadline(closed, `${cause}/${timing} real stream close`);
        if (waiting) await deadline(waiting, `${cause}/${timing} drain rejection`);
        assert.throws(() => gate.assertOpen(), { name: 'Error', message: terminalMessage });
        await assert.rejects(gate.ready(), { name: 'Error', message: terminalMessage });
        await assert.rejects(gate.finish(), { name: 'Error', message: terminalMessage });
        assert.equal(terminalCalls, 1, `${cause}/${timing}: error and close settle the terminal callback once.`);
      } finally { gate.dispose(); }
      await nextTurn();
      assert.deepEqual(listeners(controlled.output), baseline, `${cause}/${timing}: no gate listeners remain.`);
      assert.equal(controlled.output.writableEnded, false, 'The gate does not call end().');
    }
  }

  const flushing = controlledOutput(64, true);
  const baseline = listeners(flushing.output);
  let terminalCalls = 0;
  const gate = createMcpOutputGate(flushing.output, () => { terminalCalls++; });
  const closed = new Promise<void>(resolveClosed => flushing.output.once('close', resolveClosed));
  assert.equal(flushing.output.write('pending-flush-error'), true);
  const rejected = assert.rejects(gate.finish(), { name: 'Error', message: terminalMessage });
  await nextTurn();
  flushing.release(new Error('synthetic-private-flush-detail'));
  await deadline(rejected, 'finish callback failure');
  gate.dispose();
  await deadline(closed, 'real error event after the failed callback fence');
  await nextTurn();
  assert.equal(terminalCalls, 1);
  assert.deepEqual(listeners(flushing.output), baseline, 'Deferred dispose contains the asynchronous error and then removes listeners.');
});

interface RpcResponse {
  jsonrpc: string;
  id: number | string | null;
  result?: {
    content?: Array<{ type: string; text: string }>;
    structuredContent?: { facts?: Array<{ id: string; statement: string }>;
      projectionIndex?: { facts: Record<string, unknown> }; includedFactIds?: string[] };
    isError?: boolean;
  };
  error?: { code: number; message: string };
}

async function fixture() {
  const backupPath = join(folder, 'backup.jsonl');
  const inboxPath = join(folder, 'inbox.jsonl');
  const projectId = 'synthetic-output-gate';
  const facts = ['first', 'second'].map(id => ({
    key: `${projectId}\0${id}`, id, projectId, category: 'decision', topic: `Synthetic ${id}`,
    normalizedTopic: `synthetic ${id}`, statement: `LEGACY_${id}_BEGIN 完整正文 ${id}_END`,
    origin: 'user', status: 'needs-review', revision: 1,
    statusHistory: [{ status: 'needs-review', changedAt: fixtureTime }],
    evidence: [], conflictsWith: [], createdAt: fixtureTime, updatedAt: fixtureTime,
  }));
  const records = [{ type: 'threadpack_project', version: 7, projectId, createdAt: fixtureTime,
    project: { name: 'Synthetic output gate project', summary: '', importantNotes: '',
      createdAt: fixtureTime, updatedAt: fixtureTime },
    sessionCount: 0, revisionCount: 0, factCount: facts.length, updateCount: 0, claimCount: 0 },
  ...facts.map(data => ({ type: 'memory', data,
    fingerprint: createHash('sha256').update(JSON.stringify(data)).digest('hex') }))];
  const backup = Buffer.from(records.map(record => JSON.stringify(record)).join('\n') + '\n');
  const inbox = Buffer.from('\n');
  await writeFile(backupPath, backup);
  await writeFile(inboxPath, inbox);
  return { backupPath, inboxPath, backup, inbox, facts };
}

test('actual built MCP loop preserves mixed response order, final EOF and full legacy context without file writes', { timeout: 20_000 }, async () => {
  const paths = await fixture();
  const child = spawn(process.execPath, [cli, 'mcp', '--backup', paths.backupPath,
    '--inbox', paths.inboxPath, '--read-only'], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  let stdout = '';
  let stderr = '';
  let failure: Error | undefined;
  let hasClosed = false;
  child.stdout.setEncoding('utf8').on('data', (value: string) => { stdout += value; });
  child.stderr.setEncoding('utf8').on('data', (value: string) => { stderr += value; });
  child.on('error', cause => { failure = cause; });
  child.stdin.on('error', cause => { failure = cause; });
  const closed = new Promise<number | null>(resolveClosed => {
    child.once('close', code => { hasClosed = true; resolveClosed(code); });
  });
  const ping = (id: string | number) => JSON.stringify({ jsonrpc: '2.0', id, method: 'ping' });
  const legacy = JSON.stringify({ jsonrpc: '2.0', id: 'legacy', method: 'tools/call',
    params: { name: 'threadpack_project_context', arguments: { budget: 12000 } } });
  try {
    child.stdin.end(`${ping(1)}\r\n{not-json}\n${'x'.repeat(MAX_MCP_INPUT_CODE_UNITS + 1)}\n` +
      `${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n${legacy}\n${ping('尾声🙂')}`);
    assert.equal(await deadline(closed, 'mixed built CLI EOF exit'), 0, stderr);
    assert.equal(failure, undefined);
    assert.equal(stderr, '');
    assert.ok(stdout.endsWith('\n'), 'The last EOF response is completely flushed.');
    const responses = stdout.slice(0, -1).split('\n').map(line => JSON.parse(line) as RpcResponse);
    assert.deepEqual(responses.map(response => response.id), [1, null, null, 'legacy', '尾声🙂']);
    assert.deepEqual(responses[0], { jsonrpc: '2.0', id: 1, result: {} });
    assert.deepEqual(responses[1], { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Invalid JSON.' } });
    assert.deepEqual(responses[2], { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Request is too large.' } });
    assert.equal(responses[3].error, undefined);
    assert.equal(responses[3].result?.isError, false);
    assert.deepEqual(responses[3].result?.structuredContent?.facts?.map(({ id, statement }) => ({ id, statement })),
      paths.facts.map(({ id, statement }) => ({ id, statement })));
    assert.deepEqual(responses[3].result?.structuredContent?.includedFactIds, paths.facts.map(fact => fact.id));
    assert.deepEqual(Object.keys(responses[3].result?.structuredContent?.projectionIndex?.facts ?? {}), paths.facts.map(fact => fact.id));
    const text = responses[3].result?.content?.[0]?.text ?? '';
    for (const fact of paths.facts) assert.ok(text.includes(fact.statement), 'Legacy text retains each complete small statement.');
    assert.deepEqual(responses[4], { jsonrpc: '2.0', id: '尾声🙂', result: {} });
    assert.deepEqual(await readFile(paths.backupPath), paths.backup);
    assert.deepEqual(await readFile(paths.inboxPath), paths.inbox);
    assert.deepEqual((await readdir(folder)).sort(), ['backup.jsonl', 'inbox.jsonl']);
  } finally {
    if (!hasClosed) child.kill();
    await deadline(closed, 'mixed built CLI cleanup', 5_000);
  }
});
