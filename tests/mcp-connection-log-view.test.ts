import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_MCP_CONNECTION_LOG_VIEW_BYTES,
  MAX_MCP_CONNECTION_LOG_VIEW_EVENTS,
  parseMcpConnectionLogDetails,
  parseMcpConnectionLogSummary,
  serializeMcpConnectionLogActivitySummary,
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

  const result = parseMcpConnectionLogDetails(bytes);
  assert.deepEqual(result, {
    activity: {
      state: 'activity',
      event: 'tool_call',
      timestamp: '2024-06-01T12:31:00.000Z',
      serverLifecycle: {
        event: 'server_stopped',
        timestamp: '2024-06-01T12:32:00.000Z',
      },
    },
    recentEvents: [
      { event: 'server_started', timestamp },
      { event: 'client_initialize_received', timestamp },
      { event: 'tool_call', timestamp: '2024-06-01T12:31:00.000Z' },
      { event: 'server_stopped', timestamp: '2024-06-01T12:32:00.000Z' },
    ],
    hasEarlierEvents: false,
    eventCounts: {
      server_started: 1,
      client_initialize_received: 1,
      client_initialized: 0,
      rpc_request: 0,
      tool_call: 1,
      server_stopped: 1,
    },
  });
  const displayedData = JSON.stringify(result);
  for (const privateValue of ['private-client-name', 'private-principal-id', 'private-capability',
    'threadpack_project_context', 'private query text', 'private-server-path']) {
    assert.equal(displayedData.includes(privateValue), false);
  }
  assert.equal('connected' in result.activity, false);
});

test('MCP connection log details retain only the latest bounded event timeline without raw fields', () => {
  const eventTypes = ['server_started', 'client_initialize_received', 'client_initialized', 'rpc_request', 'tool_call', 'server_stopped'];
  const records = Array.from({ length: MAX_MCP_CONNECTION_LOG_VIEW_EVENTS + 13 }, (_, index) => {
    const occurredAt = new Date(Date.parse(timestamp) + index * 1000).toISOString();
    return {
      event: eventTypes[index % eventTypes.length]!,
      timestamp: occurredAt,
      line: logRecord(eventTypes[index % eventTypes.length]!, {
        privatePayload: `private-log-payload-${index}`,
      }, occurredAt),
    };
  });

  const result = parseMcpConnectionLogDetails(encodeLog(...records.map(record => record.line)));
  const retained = records.slice(-MAX_MCP_CONNECTION_LOG_VIEW_EVENTS);

  assert.equal(result.recentEvents.length, MAX_MCP_CONNECTION_LOG_VIEW_EVENTS);
  assert.deepEqual(result.recentEvents, retained.map(({ event, timestamp: occurredAt }) => ({ event, timestamp: occurredAt })));
  assert.equal(result.hasEarlierEvents, true);
  const displayedData = JSON.stringify(result);
  assert.equal(displayedData.includes('privatePayload'), false);
  assert.equal(displayedData.includes('private-log-payload-'), false);
});

test('MCP activity summary export keeps counts and a bounded timeline while excluding raw fields', () => {
  const eventTypes = ['server_started', 'client_initialize_received', 'client_initialized', 'rpc_request', 'tool_call', 'server_stopped'];
  const records = Array.from({ length: MAX_MCP_CONNECTION_LOG_VIEW_EVENTS + 5 }, (_, index) => {
    const event = eventTypes[index % eventTypes.length]!;
    const occurredAt = new Date(Date.parse(timestamp) + index * 1000).toISOString();
    return {
      event,
      timestamp: occurredAt,
      line: logRecord(event, {
        clientName: `private-client-${index}`,
        localClientPrincipalId: `private-principal-${index}`,
        declaredCapabilityNames: [`private-capability-${index}`],
        toolName: `private-tool-${index}`,
        query: `private-query-${index}`,
        payload: `private-payload-${index}`,
      }, occurredAt),
    };
  });

  const details = parseMcpConnectionLogDetails(encodeLog(...records.map(record => record.line)));
  Object.assign(details, {
    clientName: 'private-injected-client',
    payload: 'private-injected-payload',
    filename: 'private-log-file.jsonl',
    localPath: 'D:/private/mcp.log',
  });
  Object.assign(details.activity, { toolName: 'private-injected-tool', payload: 'private-injected-activity-payload' });
  Object.assign(details.recentEvents[0]!, { clientName: 'private-injected-event-client', payload: 'private-injected-event-payload' });
  const json = serializeMcpConnectionLogActivitySummary(details);
  const exported = JSON.parse(json) as {
    format: string;
    version: number;
    activity: unknown;
    eventCounts: Record<string, number>;
    recentEvents: Array<{ event: string; timestamp: string }>;
    hasEarlierEvents: boolean;
  };

  assert.equal(exported.format, 'threadpack_mcp_activity_summary');
  assert.equal(exported.version, 1);
  assert.deepEqual(exported.activity, {
    state: 'activity',
    event: 'tool_call',
    timestamp: records[52]!.timestamp,
    serverLifecycle: { event: 'server_started', timestamp: records[54]!.timestamp },
  });
  assert.deepEqual(exported.eventCounts, {
    server_started: 10,
    client_initialize_received: 9,
    client_initialized: 9,
    rpc_request: 9,
    tool_call: 9,
    server_stopped: 9,
  });
  assert.deepEqual(exported.recentEvents, records.slice(-MAX_MCP_CONNECTION_LOG_VIEW_EVENTS)
    .map(({ event, timestamp: occurredAt }) => ({ event, timestamp: occurredAt })));
  assert.equal(exported.hasEarlierEvents, true);

  for (const privateValue of [
    'clientName', 'localClientPrincipalId', 'declaredCapabilityNames', 'toolName', 'query', 'payload',
    'private-client-', 'private-principal-', 'private-capability-', 'private-tool-', 'private-query-', 'private-payload-',
    'private-injected-client', 'private-injected-tool', 'private-injected-payload',
    'private-injected-activity-payload', 'private-injected-event-client', 'private-injected-event-payload',
    'private-log-file.jsonl', 'D:/private/mcp.log',
  ]) {
    assert.equal(json.includes(privateValue), false, `export includes private value: ${privateValue}`);
  }
});

test('MCP connection log summary distinguishes empty files from server-only history', () => {
  const empty = parseMcpConnectionLogDetails(new Uint8Array());
  assert.deepEqual(empty, {
    activity: { state: 'empty' },
    recentEvents: [],
    hasEarlierEvents: false,
    eventCounts: {
      server_started: 0,
      client_initialize_received: 0,
      client_initialized: 0,
      rpc_request: 0,
      tool_call: 0,
      server_stopped: 0,
    },
  });
  assert.deepEqual(empty.activity, { state: 'empty' });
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

test('MCP connection log summary distinguishes oversized files from malformed files at the byte limit', () => {
  assert.throws(
    () => parseMcpConnectionLogSummary(new Uint8Array(MAX_MCP_CONNECTION_LOG_VIEW_BYTES + 1)),
    { message: 'log-too-large' },
  );
  assert.throws(
    () => parseMcpConnectionLogSummary(new Uint8Array(MAX_MCP_CONNECTION_LOG_VIEW_BYTES)),
    { message: 'unsupported-log' },
  );
});
