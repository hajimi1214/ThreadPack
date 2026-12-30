export const MAX_MCP_CONNECTION_LOG_VIEW_BYTES = 4 * 1024 * 1024;
const MAX_MCP_CONNECTION_LOG_LINE_BYTES = 64 * 1024;

export type McpObservedActivity =
  | { state: 'empty' }
  | { state: 'no-client-activity' }
  | { state: 'activity'; event: 'client_initialize_received' | 'client_initialized' | 'rpc_request' | 'tool_call'; timestamp: string };

const LOG_FORMAT = 'threadpack_mcp_connection_log';
const LOG_EVENTS = new Set([
  'server_started', 'client_initialize_received', 'client_initialized', 'rpc_request', 'tool_call', 'server_stopped',
]);
const CLIENT_EVENTS = new Set(['client_initialize_received', 'client_initialized', 'rpc_request', 'tool_call']);

export function parseMcpConnectionLogSummary(bytes: Uint8Array): McpObservedActivity {
  if (bytes.byteLength > MAX_MCP_CONNECTION_LOG_VIEW_BYTES) throw new Error('unsupported-log');
  if (bytes.byteLength === 0) return { state: 'empty' };

  let content: string;
  try {
    content = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new Error('unsupported-log');
  }
  if (!content.endsWith('\n')) throw new Error('unsupported-log');

  let latest: Extract<McpObservedActivity, { state: 'activity' }> | null = null;
  const encoder = new TextEncoder();
  for (const lineWithEnding of content.slice(0, -1).split('\n')) {
    const line = lineWithEnding.endsWith('\r') ? lineWithEnding.slice(0, -1) : lineWithEnding;
    if (!line || encoder.encode(line).byteLength > MAX_MCP_CONNECTION_LOG_LINE_BYTES) throw new Error('unsupported-log');

    let record: unknown;
    try {
      record = JSON.parse(line) as unknown;
    } catch {
      throw new Error('unsupported-log');
    }
    if (!record || typeof record !== 'object' || Array.isArray(record)) throw new Error('unsupported-log');

    const candidate = record as Record<string, unknown>;
    if (candidate.format !== LOG_FORMAT || candidate.version !== 1
      || typeof candidate.event !== 'string' || !LOG_EVENTS.has(candidate.event)
      || typeof candidate.timestamp !== 'string' || !Number.isFinite(Date.parse(candidate.timestamp))) {
      throw new Error('unsupported-log');
    }
    let canonicalTimestamp: string;
    try { canonicalTimestamp = new Date(candidate.timestamp).toISOString(); }
    catch { throw new Error('unsupported-log'); }
    if (canonicalTimestamp !== candidate.timestamp) throw new Error('unsupported-log');
    if (CLIENT_EVENTS.has(candidate.event)) {
      latest = { state: 'activity', event: candidate.event as Extract<McpObservedActivity, { state: 'activity' }>['event'], timestamp: candidate.timestamp };
    }
  }

  return latest ?? { state: 'no-client-activity' };
}
