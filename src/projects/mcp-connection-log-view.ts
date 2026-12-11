export const MAX_MCP_CONNECTION_LOG_VIEW_BYTES = 4 * 1024 * 1024;
export const MAX_MCP_CONNECTION_LOG_VIEW_EVENTS = 50;

export type McpObservedServerLifecycle = {
  event: 'server_started' | 'server_stopped';
  timestamp: string;
};

export type McpObservedActivity =
  | { state: 'empty' }
  | { state: 'no-client-activity'; serverLifecycle?: McpObservedServerLifecycle }
  | { state: 'activity'; event: 'client_initialize_received' | 'client_initialized' | 'rpc_request' | 'tool_call'; timestamp: string; serverLifecycle?: McpObservedServerLifecycle };

export type McpConnectionLogEvent = 'server_started' | 'client_initialize_received' | 'client_initialized'
  | 'rpc_request' | 'tool_call' | 'server_stopped';
export type McpConnectionLogEventCounts = Record<McpConnectionLogEvent, number>;
export interface McpConnectionLogRecentEvent {
  event: McpConnectionLogEvent;
  timestamp: string;
}
export interface McpConnectionLogDetails {
  activity: McpObservedActivity;
  eventCounts: McpConnectionLogEventCounts;
  recentEvents: McpConnectionLogRecentEvent[];
  hasEarlierEvents: boolean;
}

export function serializeMcpConnectionLogActivitySummary(details: McpConnectionLogDetails): string {
  const { activity } = details;
  const safeActivity: McpObservedActivity = activity.state === 'empty'
    ? { state: 'empty' }
    : activity.state === 'no-client-activity'
      ? {
        state: 'no-client-activity',
        ...(activity.serverLifecycle && { serverLifecycle: {
          event: activity.serverLifecycle.event,
          timestamp: activity.serverLifecycle.timestamp,
        } }),
      }
      : {
        state: 'activity',
        event: activity.event,
        timestamp: activity.timestamp,
        ...(activity.serverLifecycle && { serverLifecycle: {
          event: activity.serverLifecycle.event,
          timestamp: activity.serverLifecycle.timestamp,
        } }),
      };

  return `${JSON.stringify({
    format: 'threadpack_mcp_activity_summary',
    version: 1,
    activity: safeActivity,
    eventCounts: {
      server_started: details.eventCounts.server_started,
      client_initialize_received: details.eventCounts.client_initialize_received,
      client_initialized: details.eventCounts.client_initialized,
      rpc_request: details.eventCounts.rpc_request,
      tool_call: details.eventCounts.tool_call,
      server_stopped: details.eventCounts.server_stopped,
    },
    recentEvents: details.recentEvents.map(({ event, timestamp }) => ({ event, timestamp })),
    hasEarlierEvents: details.hasEarlierEvents,
  }, null, 2)}\n`;
}

const LOG_FORMAT = 'threadpack_mcp_connection_log';
const LOG_EVENTS = new Set<McpConnectionLogEvent>([
  'server_started', 'client_initialize_received', 'client_initialized', 'rpc_request', 'tool_call', 'server_stopped',
]);
const CLIENT_EVENTS = new Set<McpConnectionLogEvent>(['client_initialize_received', 'client_initialized', 'rpc_request', 'tool_call']);

export function parseMcpConnectionLogSummary(bytes: Uint8Array): McpObservedActivity {
  return parseMcpConnectionLogDetails(bytes).activity;
}

export function parseMcpConnectionLogDetails(bytes: Uint8Array): McpConnectionLogDetails {
  if (bytes.byteLength > MAX_MCP_CONNECTION_LOG_VIEW_BYTES) throw new Error('log-too-large');
  const eventCounts: McpConnectionLogEventCounts = {
    server_started: 0, client_initialize_received: 0, client_initialized: 0,
    rpc_request: 0, tool_call: 0, server_stopped: 0,
  };
  const recentEvents: McpConnectionLogRecentEvent[] = [];
  let hasEarlierEvents = false;
  if (bytes.byteLength === 0) return { activity: { state: 'empty' }, eventCounts, recentEvents, hasEarlierEvents };

  let content: string;
  try {
    content = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new Error('unsupported-log');
  }
  if (!content.endsWith('\n')) throw new Error('unsupported-log');

  let latestClientActivity: Extract<McpObservedActivity, { state: 'activity' }> | null = null;
  let latestServerLifecycle: McpObservedServerLifecycle | undefined;
  for (const lineWithEnding of content.slice(0, -1).split('\n')) {
    const line = lineWithEnding.endsWith('\r') ? lineWithEnding.slice(0, -1) : lineWithEnding;
    if (!line || line.length > 64 * 1024) throw new Error('unsupported-log');

    let record: unknown;
    try {
      record = JSON.parse(line) as unknown;
    } catch {
      throw new Error('unsupported-log');
    }
    if (!record || typeof record !== 'object' || Array.isArray(record)) throw new Error('unsupported-log');

    const candidate = record as Record<string, unknown>;
    if (candidate.format !== LOG_FORMAT || candidate.version !== 1
      || typeof candidate.event !== 'string' || !LOG_EVENTS.has(candidate.event as McpConnectionLogEvent)
      || typeof candidate.timestamp !== 'string' || !Number.isFinite(Date.parse(candidate.timestamp))
      || new Date(candidate.timestamp).toISOString() !== candidate.timestamp) {
      throw new Error('unsupported-log');
    }
    const logEvent = candidate.event as McpConnectionLogEvent;
    eventCounts[logEvent] += 1;
    recentEvents.push({ event: logEvent, timestamp: candidate.timestamp });
    if (recentEvents.length > MAX_MCP_CONNECTION_LOG_VIEW_EVENTS) {
      recentEvents.shift();
      hasEarlierEvents = true;
    }
    if (logEvent === 'server_started' || logEvent === 'server_stopped') {
      latestServerLifecycle = { event: logEvent, timestamp: candidate.timestamp };
    } else if (CLIENT_EVENTS.has(logEvent)) {
      latestClientActivity = { state: 'activity', event: logEvent as Extract<McpObservedActivity, { state: 'activity' }>['event'], timestamp: candidate.timestamp };
    }
  }

  if (!latestClientActivity) {
    return { activity: latestServerLifecycle
      ? { state: 'no-client-activity', serverLifecycle: latestServerLifecycle }
      : { state: 'no-client-activity' }, eventCounts, recentEvents, hasEarlierEvents };
  }
  return { activity: latestServerLifecycle
    ? { ...latestClientActivity, serverLifecycle: latestServerLifecycle } : latestClientActivity,
  eventCounts, recentEvents, hasEarlierEvents };
}
