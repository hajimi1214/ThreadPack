import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readBrowserStorageDiagnostics } from '../src/projects/browser-storage-diagnostics';

test('storage manager getter failure is reported as unavailable without values', async () => {
  const report = await readBrowserStorageDiagnostics(() => { throw new Error('storage getter failed'); });

  assert.deepEqual(report, {
    status: 'unavailable', usageBytes: null, quotaBytes: null, persistent: null,
  });
});

test('storage estimate failure does not prevent the persistence check', async () => {
  let persistenceChecks = 0;
  const report = await readBrowserStorageDiagnostics(() => ({
    estimate: async () => { throw new Error('estimate failed'); },
    persisted: async () => { persistenceChecks += 1; return true; },
  }));

  assert.equal(persistenceChecks, 1);
  assert.deepEqual(report, {
    status: 'unavailable', usageBytes: null, quotaBytes: null, persistent: true,
  });
});

test('missing storage manager APIs are reported as unsupported', async () => {
  const report = await readBrowserStorageDiagnostics(() => undefined);

  assert.deepEqual(report, {
    status: 'unsupported', usageBytes: null, quotaBytes: null, persistent: null,
  });
});
