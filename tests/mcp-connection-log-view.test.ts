import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_MCP_CONNECTION_LOG_VIEW_BYTES,
  parseMcpConnectionLogSummary,
} from '../src/projects/mcp-connection-log-view';

const timestamp = '2024-06-01T12:30:00.000Z';

function logRecord(event: string, extra: Record<string, unknown> = {}, occurredAt = timestamp): string {
  return JSON.stringify({
    format: 'threadpack_mcp_connection_log',
    version: 1,
    event,
    timestamp: occurredAt,
    ...extra,
  });
}

function encodeLog(...records: string[]): Uint8Array {
  return new TextEncoder().encode(`${records.join('\n')}\n`);
}

test('MCP connection log summary reports latest server lifecycle and client activity independently', () => {
  const bytes = encodeLog(
    logRecord('server_started'),
    logRecord('client_initialize_received', {
      clientName: 'private-client-name',
      localClientPrincipalId: 'private-principal-id',
      declaredCapabilityNames: ['private-capability'],
    }),
    logRecord('tool_call', {
      toolName: 'threadpack_project_context',
      query: 'private query text',
      outcome: 'success',
    }, '2024-06-01T12:31:00.000Z'),
    logRecord('server_stopped', { serverPath: 'private-server-path' }, '2024-06-01T12:32:00.000Z'),
  );

  assert.deepEqual(parseMcpConnectionLogSummary(bytes), {
    state: 'activity',
    event: 'tool_call',
    timestamp: '2024-06-01T12:31:00.000Z',
    serverLifecycle: {
      event: 'server_stopped',
      timestamp: '2024-06-01T12:32:00.000Z',
    },
  });
});

test('MCP connection log summary distinguishes empty files from server-only history', () => {
  assert.deepEqual(parseMcpConnectionLogSummary(new Uint8Array()), { state: 'empty' });
  assert.deepEqual(parseMcpConnectionLogSummary(encodeLog(logRecord('server_started'), logRecord('server_stopped'))), {
    state: 'no-client-activity',
    serverLifecycle: {
      event: 'server_stopped',
      timestamp,
    },
  });
});

test('MCP connection log summary accepts old event timestamps without claiming a live connection', () => {
  const result = parseMcpConnectionLogSummary(encodeLog(logRecord('client_initialized', {}, '2001-01-01T00:00:00.000Z')));
  assert.deepEqual(result, {
    state: 'activity',
    event: 'client_initialized',
    timestamp: '2001-01-01T00:00:00.000Z',
  });
  assert.equal('connected' in result, false);
  assert.equal('serverLifecycle' in result, false);
});

test('MCP connection log summary rejects malformed, unsupported and truncated records', () => {
  const invalidLogs = [
    new TextEncoder().encode('{invalid json}\n'),
    new TextEncoder().encode(`${logRecord('tool_call')}\n${logRecord('rpc_request')}`),
    encodeLog(logRecord('unknown_event')),
    encodeLog(JSON.stringify({ format: 'other', version: 1, event: 'tool_call', timestamp })),
    encodeLog(logRecord('tool_call', {}, 'not-a-timestamp')),
    new TextEncoder().encode(`${logRecord('server_started')}\n\n`),
    new Uint8Array([0xff, 0x0a]),
  ];

  for (const invalidLog of invalidLogs) {
    assert.throws(() => parseMcpConnectionLogSummary(invalidLog));
  }
});

test('MCP connection log summary enforces its byte limit before parsing', () => {
  assert.throws(() => parseMcpConnectionLogSummary(new Uint8Array(MAX_MCP_CONNECTION_LOG_VIEW_BYTES + 1)));
});
