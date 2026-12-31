import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isQuotaExceededRestoreError } from '../src/projects/restore-errors';

test('recognizes nested quota errors and terminates on cyclic causes', () => {
  assert.equal(isQuotaExceededRestoreError({ name: 'QuotaExceededError' }), true);
  assert.equal(isQuotaExceededRestoreError({ cause: { errors: [{ name: 'UnknownError' }, { name: 'QuotaExceededError' }] } }), true);
  const cycle: { name: string; cause?: unknown } = { name: 'UnknownError' };
  cycle.cause = cycle;
  assert.equal(isQuotaExceededRestoreError(cycle), false);
  assert.equal(isQuotaExceededRestoreError(new Error('ordinary restore failure')), false);
});
