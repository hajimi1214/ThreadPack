export const SUPPORT_EVENT_LOG_LIMIT = 100;

const SUPPORT_EVENT_CODES = [
  'runtime.javascript_error',
  'runtime.unhandled_rejection',
  'workbench.operation_error',
  'project_library.operation_error',
  'project_memory.operation_error',
] as const;

export type SupportEventCode = typeof SUPPORT_EVENT_CODES[number];

export interface SupportRuntimeEvent {
  occurredAt: string;
  code: SupportEventCode;
}

interface SupportEventTransport {
  publish(event: SupportRuntimeEvent): void;
  publishClear?(occurredAt: string): void;
  requestSnapshot?(): void;
  publishSnapshot?(events: readonly SupportRuntimeEvent[]): void;
  subscribe(listener: (value: unknown) => void): () => void;
}

interface SupportEventStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const SUPPORT_EVENT_STORAGE_KEY = 'threadpack-support-events-v1';
const SUPPORT_EVENT_STORAGE_RECORD_LIMIT = 128;
const SUPPORT_EVENT_CLEAR_MESSAGE_TYPE = 'support-event-log.clear';
const SUPPORT_EVENT_SNAPSHOT_REQUEST_TYPE = 'support-event-log.snapshot-request';
const SUPPORT_EVENT_SNAPSHOT_TYPE = 'support-event-log.snapshot';

interface SupportEventClearMessage {
  type: typeof SUPPORT_EVENT_CLEAR_MESSAGE_TYPE;
  occurredAt: string;
}

interface SupportEventSnapshotRequest {
  type: typeof SUPPORT_EVENT_SNAPSHOT_REQUEST_TYPE;
}

interface SupportEventSnapshot {
  type: typeof SUPPORT_EVENT_SNAPSHOT_TYPE;
  events: SupportRuntimeEvent[];
}

function isSupportRuntimeEvent(value: unknown): value is SupportRuntimeEvent {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const event = value as Record<string, unknown>;
  if (Object.keys(event).length !== 2 || !Object.hasOwn(event, 'occurredAt') || !Object.hasOwn(event, 'code')) return false;
  if (typeof event.code !== 'string' || !SUPPORT_EVENT_CODES.includes(event.code as SupportEventCode)
    || typeof event.occurredAt !== 'string') return false;
  const timestamp = Date.parse(event.occurredAt);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString() === event.occurredAt;
}

function isSupportEventClearMessage(value: unknown): value is SupportEventClearMessage {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const message = value as Record<string, unknown>;
  if (Object.keys(message).length !== 2 || !Object.hasOwn(message, 'type') || !Object.hasOwn(message, 'occurredAt')
    || message.type !== SUPPORT_EVENT_CLEAR_MESSAGE_TYPE || typeof message.occurredAt !== 'string') return false;
  const timestamp = Date.parse(message.occurredAt);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString() === message.occurredAt;
}

function isSupportEventSnapshotRequest(value: unknown): value is SupportEventSnapshotRequest {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const message = value as Record<string, unknown>;
  return Object.keys(message).length === 1 && Object.hasOwn(message, 'type')
    && message.type === SUPPORT_EVENT_SNAPSHOT_REQUEST_TYPE;
}

function isSupportEventSnapshot(value: unknown, limit: number): value is SupportEventSnapshot {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const message = value as Record<string, unknown>;
  return Object.keys(message).length === 2 && Object.hasOwn(message, 'type') && Object.hasOwn(message, 'events')
    && message.type === SUPPORT_EVENT_SNAPSHOT_TYPE && Array.isArray(message.events)
    && message.events.length <= limit
    && message.events.every(isSupportRuntimeEvent);
}

function compareSupportEvents(left: SupportRuntimeEvent, right: SupportRuntimeEvent): number {
  return left.occurredAt < right.occurredAt ? -1 : left.occurredAt > right.occurredAt ? 1 : 0;
}

function retainNewestEvents(events: SupportRuntimeEvent[], limit: number): void {
  // Canonical ISO timestamps sort chronologically; stable sort keeps same-time arrival order.
  events.sort(compareSupportEvents);
  if (events.length > limit) events.splice(0, events.length - limit);
}

export function createSupportEventLog(
  limit = SUPPORT_EVENT_LOG_LIMIT,
  now: () => number = Date.now,
  transport?: SupportEventTransport,
  storage?: SupportEventStorage,
) {
  if (!Number.isSafeInteger(limit) || limit < 1) throw new Error('The support event log limit must be a positive integer.');
  const events: SupportRuntimeEvent[] = [];
  const listeners = new Set<() => void>();
  let clearWatermark = -1;

  if (storage) {
    try {
      const stored = storage.getItem(SUPPORT_EVENT_STORAGE_KEY);
      if (stored && stored.length <= limit * SUPPORT_EVENT_STORAGE_RECORD_LIMIT) {
        const parsed: unknown = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          const restored = parsed.filter(isSupportRuntimeEvent);
          retainNewestEvents(restored, limit);
          events.push(...restored.map(event => ({ occurredAt: event.occurredAt, code: event.code })));
        }
      }
    } catch {
      // Storage may be disabled or contain data from an interrupted write.
    }
  }

  function append(event: SupportRuntimeEvent) {
    // BroadcastChannel delivery can place a queued pre-clear event after the clear message.
    if (Date.parse(event.occurredAt) <= clearWatermark) return;
    events.push({ occurredAt: event.occurredAt, code: event.code });
    retainNewestEvents(events, limit);
    try {
      storage?.setItem(SUPPORT_EVENT_STORAGE_KEY, JSON.stringify(events));
    } catch {
      // Storage failure must not suppress this page's in-memory support snapshot.
    }
    for (const listener of listeners) listener();
  }

  function clearLocal(watermark: number) {
    if (watermark <= clearWatermark) return;
    clearWatermark = watermark;
    const newerEvents = events.filter(event => Date.parse(event.occurredAt) > clearWatermark);
    events.splice(0, events.length, ...newerEvents);
    try {
      storage?.setItem(SUPPORT_EVENT_STORAGE_KEY, JSON.stringify(events));
    } catch {
      // Storage failure must not prevent clearing this page's in-memory snapshot.
    }
    for (const listener of listeners) listener();
  }

  function mergeSnapshot(incoming: readonly SupportRuntimeEvent[]) {
    const keys = new Set(events.map(event => JSON.stringify([event.occurredAt, event.code])));
    let changed = false;
    for (const event of incoming) {
      const key = JSON.stringify([event.occurredAt, event.code]);
      if (Date.parse(event.occurredAt) <= clearWatermark || keys.has(key)) continue;
      keys.add(key);
      events.push({ occurredAt: event.occurredAt, code: event.code });
      changed = true;
    }
    if (!changed) return;
    retainNewestEvents(events, limit);
    try {
      storage?.setItem(SUPPORT_EVENT_STORAGE_KEY, JSON.stringify(events));
    } catch {
      // Storage failure must not suppress the in-memory support snapshot.
    }
    for (const listener of listeners) listener();
  }

  transport?.subscribe(value => {
    if (isSupportEventClearMessage(value)) {
      clearLocal(Date.parse(value.occurredAt));
      return;
    }
    if (isSupportEventSnapshotRequest(value)) {
      try {
        transport.publishSnapshot?.(events.map(event => ({ ...event })));
      } catch {
        // A closed or unavailable cross-tab channel must not block diagnostics.
      }
      return;
    }
    if (isSupportEventSnapshot(value, SUPPORT_EVENT_LOG_LIMIT)) {
      mergeSnapshot(value.events);
      return;
    }
    if (isSupportRuntimeEvent(value)) append(value);
  });
  try {
    transport?.requestSnapshot?.();
  } catch {
    // A closed or unavailable cross-tab channel must not block diagnostics.
  }

  return {
    record(code: SupportEventCode) {
      if (!SUPPORT_EVENT_CODES.includes(code)) return;
      // Keep new local events after the clear even when the clock has not advanced yet.
      const eventTime = Math.max(now(), clearWatermark + 1);
      if (eventTime > 8_640_000_000_000_000) return;
      const event = { occurredAt: new Date(eventTime).toISOString(), code };
      append(event);
      try {
        transport?.publish(event);
      } catch {
        // A closed or unavailable cross-tab channel must not break local diagnostics.
      }
    },
    snapshot(): SupportRuntimeEvent[] {
      return events.map(event => ({ ...event }));
    },
    clear() {
      const newestEventTime = events.reduce((latest, event) => Math.max(latest, Date.parse(event.occurredAt)), -1);
      const watermark = Math.max(now(), clearWatermark + 1, newestEventTime + 1);
      if (watermark > 8_640_000_000_000_000) return;
      clearLocal(watermark);
      try {
        transport?.publishClear?.(new Date(watermark).toISOString());
      } catch {
        // A closed or unavailable cross-tab channel must not block local clearing.
      }
    },
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

const SUPPORT_EVENT_CHANNEL = 'threadpack-support-events-v1';

function createSupportEventTransport(): SupportEventTransport | undefined {
  if (typeof window === 'undefined' || typeof window.BroadcastChannel !== 'function') return undefined;
  try {
    const channel = new window.BroadcastChannel(SUPPORT_EVENT_CHANNEL);
    return {
      publish(event) { channel.postMessage({ occurredAt: event.occurredAt, code: event.code }); },
      publishClear(occurredAt) { channel.postMessage({ type: SUPPORT_EVENT_CLEAR_MESSAGE_TYPE, occurredAt }); },
      requestSnapshot() { channel.postMessage({ type: SUPPORT_EVENT_SNAPSHOT_REQUEST_TYPE }); },
      publishSnapshot(events) {
        channel.postMessage({ type: SUPPORT_EVENT_SNAPSHOT_TYPE, events: events.map(event => ({ ...event })) });
      },
      subscribe(listener) {
        const receive = (event: MessageEvent<unknown>) => listener(event.data);
        channel.addEventListener('message', receive);
        return () => channel.removeEventListener('message', receive);
      },
    };
  } catch {
    return undefined;
  }
}

function createSupportEventStorage(): SupportEventStorage | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window.sessionStorage;
  } catch {
    return undefined;
  }
}

const supportEventLog = createSupportEventLog(
  SUPPORT_EVENT_LOG_LIMIT, Date.now, createSupportEventTransport(), createSupportEventStorage(),
);
const installedTargets = new WeakSet<Window>();

export function recordSupportEvent(code: SupportEventCode): void {
  supportEventLog.record(code);
}

export function getSupportEventSnapshot(): SupportRuntimeEvent[] {
  return supportEventLog.snapshot();
}

export function clearSupportEvents(): void {
  supportEventLog.clear();
}

export function subscribeToSupportEvents(listener: () => void): () => void {
  return supportEventLog.subscribe(listener);
}

export function installSupportRuntimeEventCapture(target: Window = window): void {
  if (installedTargets.has(target)) return;
  installedTargets.add(target);
  target.addEventListener('error', () => recordSupportEvent('runtime.javascript_error'));
  target.addEventListener('unhandledrejection', () => recordSupportEvent('runtime.unhandled_rejection'));
}
