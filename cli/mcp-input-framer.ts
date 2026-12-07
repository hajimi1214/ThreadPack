export const MAX_MCP_INPUT_CODE_UNITS = 1_048_576;

export type McpInputFrame =
  | { type: 'line'; line: string }
  | { type: 'oversized' };

/** Frame already-decoded input without retaining an unbounded unfinished line. */
export async function* frameMcpInput(
  chunks: AsyncIterable<string>,
  maxCodeUnits = MAX_MCP_INPUT_CODE_UNITS,
): AsyncGenerator<McpInputFrame> {
  if (!Number.isSafeInteger(maxCodeUnits) || maxCodeUnits <= 0) {
    throw new RangeError('MCP input frame limit must be a positive safe integer.');
  }

  let pending = '';
  let discarding = false;
  for await (const chunk of chunks) {
    let offset = 0;
    while (offset < chunk.length) {
      const newline = chunk.indexOf('\n', offset);
      const end = newline < 0 ? chunk.length : newline;
      if (discarding) {
        // A rejected frame's tail must never become a new JSON-RPC request.
        if (newline < 0) break;
        discarding = false;
      } else if (end - offset > maxCodeUnits - pending.length) {
        // Check before slicing or concatenating; even a huge chunk adds no
        // oversized line to the retained buffer. LF alone ends rejection.
        pending = '';
        discarding = newline < 0;
        yield { type: 'oversized' };
      } else {
        pending += chunk.slice(offset, end);
        if (newline >= 0) {
          const line = pending;
          pending = '';
          yield { type: 'line', line };
        }
      }
      if (newline < 0) break;
      offset = newline + 1;
    }
  }
  if (!discarding && pending) yield { type: 'line', line: pending };
}
