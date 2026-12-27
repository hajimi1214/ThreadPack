import assert from 'node:assert/strict';
import { Writable } from 'node:stream';
import { test } from 'node:test';
import { createMcpOutputGate } from '../cli/mcp-output-gate';

const terminalMessage = 'MCP output transport closed.';
const nextTurn = () => new Promise<void>(resolveTurn => setImmediate(resolveTurn));

function controlledOutput(highWaterMark: number) {
  const callbacks: Array<(cause?: Error | null) => void> = [];
  const writes: string[] = [];
  const output = new Writable({
    highWaterMark,
    write(value, _encoding, callback) {
      writes.push(value.toString());
      callbacks.push(callback);
    },
  });
  return {
    output,
    writes,
    release(cause?: Error) {
      const callback = callbacks.shift();
      assert.ok(callback, 'A write callback is pending.');
      callback(cause);
    },
  };
}

function waitForClose(output: Writable) {
  if (output.closed) return Promise.resolve();
  return new Promise<void>(resolveClose => output.once('close', resolveClose));
}

test('normal output stays open and dispose removes idle listeners', async () => {
  const output = new Writable({ write(_value, _encoding, callback) { callback(); } });
  let terminalCalls = 0;
  const gate = createMcpOutputGate(output, () => { terminalCalls++; });

  output.write('normal');
  gate.assertOpen();
  await gate.ready();
  await gate.finish();
  gate.dispose();
  await nextTurn();

  assert.equal(terminalCalls, 0);
  assert.equal(output.listenerCount('error'), 0);
  assert.equal(output.listenerCount('close'), 0);
});

test('backpressure keeps the producer waiting until drain', async () => {
  const slow = controlledOutput(1);
  const gate = createMcpOutputGate(slow.output, () => {});
  assert.equal(slow.output.write('first'), false);

  let resumed = false;
  const waiting = gate.ready().then(() => { resumed = true; });
  assert.equal(resumed, false);
  assert.deepEqual(slow.writes, ['first']);

  slow.release();
  await waiting;
  assert.equal(resumed, true);
  assert.equal(slow.output.write('second'), false);
  slow.release();
  await nextTurn();
  gate.dispose();
  await nextTurn();
});

test('closed output fails with a safe transport error', async () => {
  const output = new Writable({ write(_value, _encoding, callback) { callback(); } });
  const closed = waitForClose(output);
  let terminalCalls = 0;
  const gate = createMcpOutputGate(output, () => { terminalCalls++; });
  output.destroy();

  await assert.rejects(gate.ready(), { message: terminalMessage });
  await closed;
  gate.dispose();
  await nextTurn();
  assert.equal(terminalCalls, 1);
  assert.equal(output.listenerCount('error'), 0);
  assert.equal(output.listenerCount('close'), 0);
});

test('asynchronous write errors reject finish without leaking the stream error', async () => {
  const slow = controlledOutput(16);
  const closed = waitForClose(slow.output);
  let terminalCalls = 0;
  const gate = createMcpOutputGate(slow.output, () => { terminalCalls++; });
  slow.output.write('pending');
  const finishing = gate.finish();

  slow.release(new Error('private stream detail'));
  await assert.rejects(finishing, { message: terminalMessage });
  await closed;
  gate.dispose();
  await nextTurn();

  assert.equal(terminalCalls, 1);
  assert.equal(slow.output.listenerCount('error'), 0);
});

test('timeout destroys a stalled output and rejects drain waiters', async () => {
  const stalled = controlledOutput(1);
  const closed = waitForClose(stalled.output);
  let terminalCalls = 0;
  const gate = createMcpOutputGate(stalled.output, () => { terminalCalls++; }, 15);
  stalled.output.write('blocked');

  await assert.rejects(gate.ready(), { message: terminalMessage });
  await closed;
  gate.dispose();
  await nextTurn();

  assert.equal(stalled.output.destroyed, true);
  assert.equal(terminalCalls, 1);
  assert.equal(stalled.output.listenerCount('error'), 0);
});

test('finish is a flush fence for writes below the drain threshold', async () => {
  const slow = controlledOutput(32);
  const gate = createMcpOutputGate(slow.output, () => {});
  slow.output.write('queued');
  let finished = false;
  const finishing = gate.finish().then(() => { finished = true; });

  assert.deepEqual(slow.writes, ['queued']);
  slow.release();
  await nextTurn();
  assert.deepEqual(slow.writes, ['queued', '']);
  assert.equal(finished, false);

  slow.release();
  await finishing;
  assert.equal(finished, true);
  gate.dispose();
  await nextTurn();
});

test('dispose keeps error handling until queued writes cross the flush fence', async () => {
  const slow = controlledOutput(32);
  const gate = createMcpOutputGate(slow.output, () => {});
  slow.output.write('queued');
  gate.dispose();

  assert.equal(slow.output.listenerCount('error'), 1);
  slow.release();
  await nextTurn();
  assert.deepEqual(slow.writes, ['queued', '']);

  slow.release();
  await nextTurn();
  await nextTurn();
  assert.equal(slow.output.listenerCount('error'), 0);
  assert.equal(slow.output.listenerCount('close'), 0);
});
