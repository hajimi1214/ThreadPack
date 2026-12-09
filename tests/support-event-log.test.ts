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
