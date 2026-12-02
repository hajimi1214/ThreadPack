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

export function createSupportEventLog(limit = SUPPORT_EVENT_LOG_LIMIT, now: () => number = Date.now) {
  if (!Number.isSafeInteger(limit) || limit < 1) throw new Error('The support event log limit must be a positive integer.');
  const events: SupportRuntimeEvent[] = [];
  const listeners = new Set<() => void>();

  return {
    record(code: SupportEventCode) {
      if (!SUPPORT_EVENT_CODES.includes(code)) return;
      events.push({ occurredAt: new Date(now()).toISOString(), code });
      if (events.length > limit) events.splice(0, events.length - limit);
      for (const listener of listeners) listener();
    },
    snapshot(): SupportRuntimeEvent[] {
      return events.map(event => ({ ...event }));
    },
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

const supportEventLog = createSupportEventLog();
const installedTargets = new WeakSet<Window>();

export function recordSupportEvent(code: SupportEventCode): void {
  supportEventLog.record(code);
}

export function getSupportEventSnapshot(): SupportRuntimeEvent[] {
  return supportEventLog.snapshot();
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
