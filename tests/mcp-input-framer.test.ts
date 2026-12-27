import assert from 'node:assert/strict';
import { test } from 'node:test';
import { frameMcpInput, MAX_MCP_INPUT_BYTES } from '../cli/mcp-input-framer';
import type { McpInputFrame } from '../cli/mcp-input-framer';

async function* chunks(values: Uint8Array[]) { yield* values; }

async function collect(values: Uint8Array[], limit = MAX_MCP_INPUT_BYTES): Promise<McpInputFrame[]> {
  const frames: McpInputFrame[] = [];
  for await (const frame of frameMcpInput(chunks(values), limit)) frames.push(frame);
  return frames;
}

test('MCP input framing validates positive safe byte limits', async () => {
  assert.equal(MAX_MCP_INPUT_BYTES, 1_048_576);
  for (const limit of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    await assert.rejects(frameMcpInput(chunks([]), limit).next(), RangeError);
  }
  assert.deepEqual(await collect([], 8), []);
});

test('MCP input framing preserves CRLF, empty frames and final unterminated input', async () => {
  assert.deepEqual(await collect([
    Buffer.alloc(0), Buffer.from('\n'), Buffer.from('a\r'), Buffer.from('\n1234'), Buffer.from('5678\nOK'),
  ], 8), [
    { type: 'line', line: '' }, { type: 'line', line: 'a\r' },
    { type: 'line', line: '12345678' }, { type: 'line', line: 'OK' },
  ]);
});

test('MCP input framing decodes UTF-8 only after reassembling split bytes', async () => {
  const input = Buffer.from('中文🙂\n恢复🌊');
  const values = Array.from(input, value => Uint8Array.of(value));
  assert.deepEqual(await collect(values, 10), [
    { type: 'line', line: '中文🙂' }, { type: 'line', line: '恢复🌊' },
  ]);
});

test('MCP input limits count UTF-8 bytes rather than decoded code units', async () => {
  assert.deepEqual(await collect([Buffer.from('中'), Buffer.from('🙂\nOK\n')], 7), [
    { type: 'line', line: '中🙂' }, { type: 'line', line: 'OK' },
  ]);
  assert.deepEqual(await collect([Buffer.from('中'), Buffer.from('🙂\nOK\n')], 6), [
    { type: 'oversized' }, { type: 'line', line: 'OK' },
  ]);
});

test('MCP input limits include CR but exclude LF', async () => {
  assert.deepEqual(await collect([Buffer.from('12345678\r\nOK')], 8), [
    { type: 'oversized' }, { type: 'line', line: 'OK' },
  ]);
});

test('MCP input rejects a huge whitespace chunk once without accepting its EOF tail', async () => {
  assert.deepEqual(await collect([Buffer.alloc(100_000, 0x20), Buffer.from('discarded without LF')], 8), [
    { type: 'oversized' },
  ]);
});

test('MCP input rejects before pulling a delimiter and discards the whole rejected frame', async () => {
  let pulled = 0;
  async function* delayedTail() {
    for (const value of ['1234', '5678', '9', '{"jsonrpc":"2.0","id":1,"method":"ping"}\r', '\nOK\n']) {
      pulled++;
      yield Buffer.from(value);
    }
  }
  const stream = frameMcpInput(delayedTail(), 8);
  assert.deepEqual(await stream.next(), { value: { type: 'oversized' }, done: false });
  assert.equal(pulled, 3);
  assert.deepEqual(await stream.next(), { value: { type: 'line', line: 'OK' }, done: false });
  assert.deepEqual(await stream.next(), { value: undefined, done: true });
});

test('MCP input recovers from multiple oversized lines in a single chunk', async () => {
  assert.deepEqual(await collect([Buffer.from('123456789\nABCDEFGHI\nOK\n')], 8), [
    { type: 'oversized' }, { type: 'oversized' }, { type: 'line', line: 'OK' },
  ]);
});

test('MCP input applies its cap to each line rather than the whole chunk', async () => {
  const frames = await collect([Buffer.from('12345678\n'.repeat(100))], 8);
  assert.equal(frames.length, 100);
  assert.ok(frames.every(frame => frame.type === 'line' && frame.line === '12345678'));
});

test('MCP input retains accepted bytes independently of a reused source buffer', async () => {
  async function* reusedBuffer() {
    const value = Buffer.from('中');
    yield value;
    value.fill(0x78);
    yield Buffer.from('\n');
  }
  const frames: McpInputFrame[] = [];
  for await (const frame of frameMcpInput(reusedBuffer(), 3)) frames.push(frame);
  assert.deepEqual(frames, [{ type: 'line', line: '中' }]);
});
