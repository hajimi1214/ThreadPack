import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSupportEventLog } from '../src/support-event-log';
import type { SupportEventCode } from '../src/support-event-log';

test('support event log keeps a bounded snapshot of fixed event codes and timestamps', () => {
  let currentTime = Date.parse('2026-12-02T00:00:00.000Z');
  const log = createSupportEventLog(2, () => currentTime);

  log.record('runtime.javascript_error');
  currentTime += 1000;
  log.record('workbench.operation_error');
  currentTime += 1000;
  log.record('runtime.unhandled_rejection');

  const snapshot = log.snapshot();
  assert.deepEqual(snapshot, [
    { occurredAt: '2026-12-02T00:00:01.000Z', code: 'workbench.operation_error' },
    { occurredAt: '2026-12-02T00:00:02.000Z', code: 'runtime.unhandled_rejection' },
  ]);
  snapshot[0]!.code = 'runtime.javascript_error';
  assert.equal(log.snapshot()[0]?.code, 'workbench.operation_error');
});

test('support event log rejects an invalid capacity', () => {
  assert.throws(() => createSupportEventLog(0), /positive integer/);
});

test('support event log drops values outside its fixed event-code allowlist', () => {
  const log = createSupportEventLog();
  log.record('PRIVATE_ERROR_MESSAGE_SECRET' as SupportEventCode);
  assert.deepEqual(log.snapshot(), []);
});

test('support event subscriptions receive events and stop after unsubscribe', () => {
  const log = createSupportEventLog(2, () => Date.parse('2026-12-02T00:00:00.000Z'));
  let notificationCount = 0;
  const unsubscribe = log.subscribe(() => { notificationCount++; });

  log.record('runtime.javascript_error');
  log.record('runtime.unhandled_rejection');
  unsubscribe();
  log.record('project_library.operation_error');

  assert.equal(notificationCount, 2);
  assert.deepEqual(log.snapshot().map(event => event.code), [
    'runtime.unhandled_rejection', 'project_library.operation_error',
  ]);
});

test('support event logs share only validated bounded events without forwarding received messages', () => {
  const ports: Array<{ receive?: (value: unknown) => void }> = [];
  const publishCounts: number[] = [];
  const createTransport = () => {
    const index = ports.length;
    const port = { receive: undefined as ((value: unknown) => void) | undefined };
    ports.push(port);
    publishCounts.push(0);
    return {
      publish(event: { occurredAt: string; code: string }) {
        publishCounts[index] = publishCounts[index]! + 1;
        ports.forEach((other, otherIndex) => { if (otherIndex !== index) other.receive?.(event); });
      },
      subscribe(listener: (value: unknown) => void) {
        port.receive = listener;
        return () => { port.receive = undefined; };
      },
      inject(value: unknown) {
        ports.forEach((other, otherIndex) => { if (otherIndex !== index) other.receive?.(value); });
      },
    };
  };
  const firstTransport = createTransport();
  const secondTransport = createTransport();
  const first = createSupportEventLog(3, () => Date.parse('2026-12-02T00:00:00.000Z'), firstTransport);
  const second = createSupportEventLog(2, () => Date.parse('2026-12-02T00:00:01.000Z'), secondTransport);
  let secondNotifications = 0;
  second.subscribe(() => { secondNotifications++; });

  first.record('runtime.javascript_error');
  first.record('workbench.operation_error');
  first.record('project_memory.operation_error');

  assert.equal(secondNotifications, 3);
  assert.equal(publishCounts[0], 3);
  assert.equal(publishCounts[1], 0);
  assert.deepEqual(second.snapshot(), [
    { occurredAt: '2026-12-02T00:00:00.000Z', code: 'workbench.operation_error' },
    { occurredAt: '2026-12-02T00:00:00.000Z', code: 'project_memory.operation_error' },
  ]);

  const beforeInvalidMessages = second.snapshot();
  const sendInvalid = (value: unknown) => firstTransport.inject(value);
  sendInvalid({ occurredAt: '2026-12-02T00:00:00.000Z', code: 'PRIVATE_ERROR_MESSAGE_SECRET' });
  sendInvalid({ occurredAt: '2026-12-02', code: 'runtime.javascript_error' });
  sendInvalid({ occurredAt: '2026-12-02T00:00:00.000Z', code: 'runtime.javascript_error', detail: 'private' });
  sendInvalid(null);

  assert.deepEqual(second.snapshot(), beforeInvalidMessages);
  assert.equal(secondNotifications, 3);
  assert.equal(publishCounts[1], 0);
});

test('support event log keeps the newest timestamped events when a delayed tab event arrives', () => {
  let receive: (value: unknown) => void = () => {};
  let currentTime = Date.parse('2026-12-02T00:00:01.000Z');
  const transport = {
    publish() {},
    subscribe(listener: (value: unknown) => void) {
      receive = listener;
      return () => { receive = () => {}; };
    },
  };
  const log = createSupportEventLog(3, () => currentTime, transport);

  log.record('runtime.javascript_error');
  currentTime = Date.parse('2026-12-02T00:00:03.000Z');
  log.record('workbench.operation_error');
  currentTime = Date.parse('2026-12-02T00:00:04.000Z');
  log.record('project_memory.operation_error');
  receive({ occurredAt: '2026-12-02T00:00:02.000Z', code: 'runtime.unhandled_rejection' });

  assert.deepEqual(log.snapshot(), [
    { occurredAt: '2026-12-02T00:00:02.000Z', code: 'runtime.unhandled_rejection' },
    { occurredAt: '2026-12-02T00:00:03.000Z', code: 'workbench.operation_error' },
    { occurredAt: '2026-12-02T00:00:04.000Z', code: 'project_memory.operation_error' },
  ]);
});

test('support event logs restore only bounded allowlisted session events after reload', () => {
  const values = new Map<string, string>();
  const storage = {
    getItem(key: string) { return values.get(key) ?? null; },
    setItem(key: string, value: string) { values.set(key, value); },
  };
  let currentTime = Date.parse('2026-12-02T00:00:00.000Z');
  const firstPage = createSupportEventLog(2, () => currentTime, undefined, storage);
  firstPage.record('runtime.javascript_error');
  currentTime += 1000;
  firstPage.record('workbench.operation_error');
  currentTime += 1000;
  firstPage.record('project_memory.operation_error');

  const restoredPage = createSupportEventLog(2, () => currentTime, undefined, storage);
  assert.deepEqual(restoredPage.snapshot(), [
    { occurredAt: '2026-12-02T00:00:01.000Z', code: 'workbench.operation_error' },
    { occurredAt: '2026-12-02T00:00:02.000Z', code: 'project_memory.operation_error' },
  ]);
  const persisted = JSON.parse([...values.values()][0]!) as unknown[];
  assert.equal(persisted.length, 2);
  assert.deepEqual(Object.keys(persisted[0] as object).sort(), ['code', 'eventId', 'occurredAt']);
  assert.match((persisted[0] as { eventId: string }).eventId, /^[a-z\d-]{1,128}$/i);

  values.set([...values.keys()][0]!, JSON.stringify([
    { occurredAt: '2026-12-02T00:00:03.000Z', code: 'runtime.unhandled_rejection' },
    { occurredAt: 'not-a-date', code: 'runtime.javascript_error' },
    { occurredAt: '2026-12-02T00:00:05.000Z', code: 'runtime.javascript_error', detail: 'private' },
  ]));
  const validatedPage = createSupportEventLog(2, () => currentTime, undefined, storage);
  assert.deepEqual(validatedPage.snapshot(), [
    { occurredAt: '2026-12-02T00:00:03.000Z', code: 'runtime.unhandled_rejection' },
  ]);
});

test('support event storage failures keep the current page event in memory', () => {
  const unavailableStorage = {
    getItem() { throw new Error('storage unavailable'); },
    setItem() { throw new Error('storage quota exceeded'); },
  };
  const log = createSupportEventLog(2, () => Date.parse('2026-12-02T00:00:00.000Z'), undefined, unavailableStorage);
  log.record('runtime.javascript_error');
  assert.deepEqual(log.snapshot(), [{ occurredAt: '2026-12-02T00:00:00.000Z', code: 'runtime.javascript_error' }]);
});

test('support event log clears the session snapshot and notifies subscribers', () => {
  const values = new Map<string, string>();
  const storage = {
    getItem(key: string) { return values.get(key) ?? null; },
    setItem(key: string, value: string) { values.set(key, value); },
  };
  const log = createSupportEventLog(2, () => Date.parse('2026-12-02T00:00:00.000Z'), undefined, storage);
  let notifications = 0;
  log.record('runtime.javascript_error');
  log.subscribe(() => { notifications++; });

  log.clear();

  assert.deepEqual(log.snapshot(), []);
  assert.equal(notifications, 1);
  assert.deepEqual(JSON.parse([...values.values()][0]!), []);
});

test('support event clearing propagates to other tabs without forwarding the clear again', () => {
  const ports: Array<{ receive?: (value: unknown) => void; queue: unknown[] }> = [];
  const publishCounts = [0, 0];
  const createTransport = (index: number) => {
    const port = { receive: undefined as ((value: unknown) => void) | undefined, queue: [] as unknown[] };
    ports[index] = port;
    const publish = (value: unknown) => {
      publishCounts[index] = publishCounts[index]! + 1;
      ports.forEach((other, otherIndex) => {
        if (otherIndex !== index) {
          if (other.receive) other.receive(value);
          else other.queue.push(value);
        }
      });
    };
    return {
      publish(event: { occurredAt: string; code: string }) { publish(event); },
      publishClear(occurredAt: string) { publish({ type: 'support-event-log.clear', occurredAt }); },
      subscribe(listener: (value: unknown) => void) {
        port.receive = listener;
        for (const value of port.queue.splice(0)) listener(value);
        return () => { port.receive = undefined; };
      },
    };
  };
  const createStorage = () => {
    const values = new Map<string, string>();
    return {
      values,
      getItem(key: string) { return values.get(key) ?? null; },
      setItem(key: string, value: string) { values.set(key, value); },
    };
  };
  const firstStorage = createStorage();
  const secondStorage = createStorage();
  const first = createSupportEventLog(3, () => Date.parse('2026-12-02T00:00:00.000Z'), createTransport(0), firstStorage);
  const second = createSupportEventLog(3, () => Date.parse('2026-12-02T00:00:01.000Z'), createTransport(1), secondStorage);
  let firstNotifications = 0;
  let secondNotifications = 0;
  first.subscribe(() => { firstNotifications++; });
  second.subscribe(() => { secondNotifications++; });

  first.record('runtime.javascript_error');
  assert.deepEqual(second.snapshot(), [{
    occurredAt: '2026-12-02T00:00:00.000Z', code: 'runtime.javascript_error',
  }]);
  first.clear();

  assert.deepEqual(first.snapshot(), []);
  assert.deepEqual(second.snapshot(), []);
  assert.deepEqual(JSON.parse([...firstStorage.values.values()][0]!), []);
  assert.deepEqual(JSON.parse([...secondStorage.values.values()][0]!), []);
  assert.equal(firstNotifications, 2);
  assert.equal(secondNotifications, 2);
  assert.deepEqual(publishCounts, [2, 0]);
});

test('a delayed pre-clear event stays discarded while post-clear events are accepted', () => {
  const queues: unknown[][] = [[], []];
  const listeners: Array<((value: unknown) => void) | undefined> = [];
  const createTransport = (index: number) => ({
    publish(event: { occurredAt: string; code: string }) { queues[1 - index]!.push(event); },
    publishClear(occurredAt: string) {
      queues[1 - index]!.push({ type: 'support-event-log.clear', occurredAt });
    },
    subscribe(listener: (value: unknown) => void) {
      listeners[index] = listener;
      return () => { listeners[index] = undefined; };
    },
  });
  const deliver = (endpoint: number, queueIndex = 0) => {
    const [message] = queues[endpoint]!.splice(queueIndex, 1);
    assert.notEqual(message, undefined, 'expected a queued message');
    listeners[endpoint]!(message);
  };
  const createStorage = () => {
    const values = new Map<string, string>();
    return {
      values,
      getItem(key: string) { return values.get(key) ?? null; },
      setItem(key: string, value: string) { values.set(key, value); },
    };
  };
  let firstTime = Date.parse('2026-12-02T00:00:03.000Z');
  const firstStorage = createStorage();
  const secondStorage = createStorage();
  const first = createSupportEventLog(3, () => firstTime, createTransport(0), firstStorage);
  const second = createSupportEventLog(3, () => Date.parse('2026-12-02T00:00:01.000Z'), createTransport(1), secondStorage);

  second.record('runtime.javascript_error');
  assert.equal(queues[0]!.length, 1, 'the old event is queued for the first tab');
  first.clear();
  assert.equal(queues[1]!.length, 1, 'the clear control message is queued for the second tab');

  deliver(1);
  deliver(0);
  assert.deepEqual(first.snapshot(), []);
  assert.deepEqual(second.snapshot(), []);
  assert.deepEqual(JSON.parse([...firstStorage.values.values()][0]!), []);
  assert.deepEqual(JSON.parse([...secondStorage.values.values()][0]!), []);

  firstTime += 1000;
  first.record('project_memory.operation_error');
  deliver(1);
  const postClearEvent = { occurredAt: '2026-12-02T00:00:04.000Z', code: 'project_memory.operation_error' };
  assert.deepEqual(first.snapshot(), [postClearEvent]);
  assert.deepEqual(second.snapshot(), [postClearEvent]);
});

test('a new tab requests a bounded shared snapshot and merges it without rebroadcasting', () => {
  const ports: Array<{ receive?: (value: unknown) => void }> = [];
  const publishCounts = Array.from({ length: 2 }, () => ({ event: 0, clear: 0, request: 0, snapshot: 0 }));
  const send = (sender: number, value: unknown) => ports.forEach((port, index) => {
    if (index !== sender) port.receive?.(value);
  });
  const createTransport = (index: number) => {
    const port = { receive: undefined as ((value: unknown) => void) | undefined };
    ports[index] = port;
    return {
      publish(event: { occurredAt: string; code: string }) {
        publishCounts[index]!.event++;
        send(index, event);
      },
      publishClear(occurredAt: string) {
        publishCounts[index]!.clear++;
        send(index, { type: 'support-event-log.clear', occurredAt });
      },
      requestSnapshot() {
        publishCounts[index]!.request++;
        send(index, { type: 'support-event-log.snapshot-request' });
      },
      publishSnapshot(events: readonly { occurredAt: string; code: string }[]) {
        publishCounts[index]!.snapshot++;
        send(index, { type: 'support-event-log.snapshot', events });
      },
      subscribe(listener: (value: unknown) => void) {
        port.receive = listener;
        return () => { port.receive = undefined; };
      },
      inject(value: unknown) { port.receive?.(value); },
    };
  };
  let currentTime = Date.parse('2026-12-02T00:00:00.000Z');
  const existingTransport = createTransport(0);
  const existingTab = createSupportEventLog(3, () => currentTime, existingTransport);
  existingTab.record('runtime.javascript_error');
  currentTime += 1000;
  existingTab.record('workbench.operation_error');
  currentTime += 1000;
  existingTab.record('project_memory.operation_error');
  currentTime += 1000;
  existingTab.record('runtime.unhandled_rejection');

  const newTransport = createTransport(1);
  const newTab = createSupportEventLog(2, () => currentTime, newTransport);

  assert.deepEqual(newTab.snapshot(), [
    { occurredAt: '2026-12-02T00:00:02.000Z', code: 'project_memory.operation_error' },
    { occurredAt: '2026-12-02T00:00:03.000Z', code: 'runtime.unhandled_rejection' },
  ]);
  assert.deepEqual(publishCounts, [
    { event: 4, clear: 0, request: 1, snapshot: 1 },
    { event: 0, clear: 0, request: 1, snapshot: 0 },
  ], 'each tab asks once; requests and responses are not echoed');

  const existing = existingTab.snapshot()[2]!;
  const added = { occurredAt: '2026-12-02T00:00:04.000Z', code: 'runtime.javascript_error' };
  newTransport.inject({
    type: 'support-event-log.snapshot',
    events: [existing, added, added],
  });
  assert.deepEqual(newTab.snapshot(), [
    { occurredAt: '2026-12-02T00:00:03.000Z', code: 'runtime.unhandled_rejection' },
    added,
  ], 'duplicate event tuples are merged once and the recipient remains bounded');
  assert.deepEqual(publishCounts[1], { event: 0, clear: 0, request: 1, snapshot: 0 },
    'receiving a snapshot does not send another snapshot');

  for (const invalidRequest of [
    'support-event-log.snapshot-request',
    { type: 'support-event-log.snapshot-request', extra: true },
    { type: 'support-event-log.snapshot', events: [] },
  ]) existingTransport.inject(invalidRequest);
  assert.equal(publishCounts[0]!.snapshot, 1, 'malformed requests do not trigger a response');

  const beforeInvalidMessages = newTab.snapshot();
  for (const invalid of [
    'support-event-log.snapshot',
    { type: 'support-event-log.snapshot', events: [{ ...added, detail: 'private' }] },
    { type: 'support-event-log.snapshot', events: [{ ...added, code: 'PRIVATE_ERROR_MESSAGE_SECRET' }] },
    { type: 'support-event-log.snapshot', events: [{ ...added, occurredAt: 'not-a-date' }] },
    { type: 'support-event-log.snapshot', events: [added], extra: 'ignored fields are forbidden' },
    { type: 'support-event-log.snapshot', events: 'not-an-array' },
  ]) newTransport.inject(invalid);
  assert.deepEqual(newTab.snapshot(), beforeInvalidMessages, 'malformed or non-allowlisted snapshots are ignored');
});

test('support-event snapshots preserve same-time events by event ID and ignore repeated IDs', () => {
  let receive: (value: unknown) => void = () => {};
  const transport = {
    publish() {},
    subscribe(listener: (value: unknown) => void) {
      receive = listener;
      return () => { receive = () => {}; };
    },
  };
  const log = createSupportEventLog(5, () => Date.parse('2026-12-02T00:00:01.000Z'), transport);
  const first = {
    eventId: '00000000-0000-4000-8000-000000000001',
    occurredAt: '2026-12-02T00:00:00.000Z', code: 'runtime.javascript_error',
  };
  const second = {
    eventId: '00000000-0000-4000-8000-000000000002',
    occurredAt: first.occurredAt, code: first.code,
  };
  const snapshot = { type: 'support-event-log.snapshot', events: [first, second, first] };

  receive(snapshot);
  assert.equal(log.snapshot().length, 2, 'distinct IDs survive identical timestamps and codes while repeated IDs count once');
  receive(snapshot);
  assert.equal(log.snapshot().length, 2, 'replaying a snapshot does not recount either event');
});

test('a pre-clear shared snapshot delivered late cannot restore cleared events', () => {
  const queues: unknown[][] = [[], []];
  const listeners: Array<((value: unknown) => void) | undefined> = [];
  const createTransport = (index: number) => ({
    publish(event: { occurredAt: string; code: string }) { queues[1 - index]!.push(event); },
    publishClear(occurredAt: string) {
      queues[1 - index]!.push({ type: 'support-event-log.clear', occurredAt });
    },
    requestSnapshot() { queues[1 - index]!.push({ type: 'support-event-log.snapshot-request' }); },
    publishSnapshot(events: readonly { occurredAt: string; code: string }[]) {
      queues[1 - index]!.push({ type: 'support-event-log.snapshot', events });
    },
    subscribe(listener: (value: unknown) => void) {
      listeners[index] = listener;
      return () => { listeners[index] = undefined; };
    },
  });
  const deliver = (endpoint: number, index = 0) => {
    const [message] = queues[endpoint]!.splice(index, 1);
    assert.notEqual(message, undefined, 'expected a queued message');
    listeners[endpoint]!(message);
  };
  let firstTime = Date.parse('2026-12-02T00:00:03.000Z');
  const firstTransport = createTransport(0);
  const first = createSupportEventLog(3, () => firstTime, firstTransport);
  first.record('runtime.javascript_error');
  queues[1]!.length = 0; // The first tab opened before any peer could answer its initial request.
  const second = createSupportEventLog(3, () => Date.parse('2026-12-02T00:00:01.000Z'), createTransport(1));
  deliver(0); // The second tab requests the first tab's pre-clear snapshot.
  assert.equal(queues[1]!.length, 1, 'the first tab queued a snapshot response for the new tab');
  first.clear();
  assert.equal(queues[1]!.length, 2, 'the clear watermark follows the queued snapshot response');

  deliver(1, 1); // Apply clear before the older queued snapshot response.
  deliver(1, 0);
  assert.deepEqual(first.snapshot(), []);
  assert.deepEqual(second.snapshot(), []);

  firstTime += 1000;
  first.record('project_memory.operation_error');
  deliver(1);
  assert.deepEqual(second.snapshot(), [
    { occurredAt: '2026-12-02T00:00:04.000Z', code: 'project_memory.operation_error' },
  ], 'post-clear events remain eligible after late pre-clear data is dropped');
});
