import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_MCP_CONNECTION_LOG_VIEW_BYTES,
  parseMcpConnectionLogSummary,
} from '../src/projects/mcp-connection-log-view';

const timestamp = '2024-06-01T12:30:00.000Z';

function logRecord(event: string, extra: Record<string, unknown> = {}, occurredAt = timestamp): string {
  return JSON.stringify({ format: 'threadpack_mcp_connection_log', version: 1, event, timestamp: occurredAt, ...extra });
}

function encodeLog(...records: string[]): Uint8Array {
  return new TextEncoder().encode(records.join('\n') + '\n');
}

test('MCP log summary exposes only the last client event and timestamp', () => {
  const bytes = encodeLog(
    logRecord('server_started'),
    logRecord('client_initialize_received', {
      clientName: 'private-client-name', localClientPrincipalId: 'private-principal-id',
      declaredCapabilityNames: ['private-capability'],
    }),
    logRecord('tool_call', {
      toolName: 'threadpack_project_context', query: 'private query text', outcome: 'success', token: 'private-secret',
    }, '2024-06-01T12:31:00.000Z'),
  );

  assert.deepEqual(parseMcpConnectionLogSummary(bytes), {
    state: 'activity', event: 'tool_call', timestamp: '2024-06-01T12:31:00.000Z',
  });
  assert.doesNotMatch(JSON.stringify(parseMcpConnectionLogSummary(bytes)), /private-client-name|private-principal-id|threadpack_project_context|private query text|private-secret/);
});

test('MCP log summary distinguishes empty files and server-only history', () => {
  assert.deepEqual(parseMcpConnectionLogSummary(new Uint8Array()), { state: 'empty' });
  assert.deepEqual(parseMcpConnectionLogSummary(encodeLog(logRecord('server_started'), logRecord('server_stopped'))), {
    state: 'no-client-activity',
  });
});

test('MCP log summary accepts old event timestamps without implying a live connection', () => {
  const result = parseMcpConnectionLogSummary(encodeLog(logRecord('client_initialized', {}, '2001-01-01T00:00:00.000Z')));
  assert.deepEqual(result, { state: 'activity', event: 'client_initialized', timestamp: '2001-01-01T00:00:00.000Z' });
  assert.equal('connected' in result, false);
});

test('MCP log summary rejects malformed, unsupported, truncated and non-canonical records', () => {
  const invalidLogs = [
    new TextEncoder().encode('{invalid json}\n'),
    new TextEncoder().encode(logRecord('tool_call') + '\n' + logRecord('rpc_request')),
    encodeLog(logRecord('unknown_event')),
    encodeLog(JSON.stringify({ format: 'other', version: 1, event: 'tool_call', timestamp })),
    encodeLog(logRecord('tool_call', {}, 'not-a-timestamp')),
    encodeLog(logRecord('tool_call', {}, '2024-06-01T12:30:00Z')),
    new TextEncoder().encode(logRecord('server_started') + '\n\n'),
    new Uint8Array([0xff, 0x0a]),
  ];
  for (const invalidLog of invalidLogs) assert.throws(() => parseMcpConnectionLogSummary(invalidLog));
});

test('MCP log summary enforces total and per-record byte limits before rendering', () => {
  assert.throws(() => parseMcpConnectionLogSummary(new Uint8Array(MAX_MCP_CONNECTION_LOG_VIEW_BYTES + 1)));
  assert.throws(() => parseMcpConnectionLogSummary(encodeLog(logRecord('tool_call', { privateField: 'x'.repeat(65 * 1024) }))));
});
