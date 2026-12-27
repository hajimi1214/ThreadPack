export const MAX_MCP_INPUT_BYTES = 1_048_576;

export type McpInputFrame =
  | { type: 'line'; line: string }
  | { type: 'oversized' };

export async function* frameMcpInput(
  chunks: AsyncIterable<Uint8Array>,
  maxBytes = MAX_MCP_INPUT_BYTES,
): AsyncGenerator<McpInputFrame> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0) {
    throw new RangeError('MCP input frame limit must be a positive safe integer.');
  }

  let pending = Buffer.alloc(0);
  let pendingBytes = 0;
  let discarding = false;
  for await (const value of chunks) {
    const chunk = Buffer.isBuffer(value) ? value : Buffer.from(value.buffer, value.byteOffset, value.byteLength);
    let offset = 0;
    while (offset < chunk.length) {
      const newline = chunk.indexOf(0x0a, offset);
      const end = newline < 0 ? chunk.length : newline;
      const segmentBytes = end - offset;
      if (discarding) {
        if (newline < 0) break;
        discarding = false;
      } else if (segmentBytes > maxBytes - pendingBytes) {
        pendingBytes = 0;
        discarding = newline < 0;
        yield { type: 'oversized' };
      } else {
        const requiredBytes = pendingBytes + segmentBytes;
        if (requiredBytes > pending.length) {
          const expanded = Buffer.alloc(Math.min(maxBytes, Math.max(requiredBytes, pending.length * 2)));
          pending.copy(expanded, 0, 0, pendingBytes);
          pending = expanded;
        }
        chunk.copy(pending, pendingBytes, offset, end);
        pendingBytes = requiredBytes;
        if (newline >= 0) {
          const line = pending.toString('utf8', 0, pendingBytes);
          pendingBytes = 0;
          yield { type: 'line', line };
        }
      }
      if (newline < 0) break;
      offset = newline + 1;
    }
  }
  if (!discarding && pendingBytes) yield { type: 'line', line: pending.toString('utf8', 0, pendingBytes) };
}
