import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ProjectMemoryFact, ProjectTaskClaimEvent } from '../src/projects/memory-types';
import { deriveTaskClaimOperationSnapshot, deriveTaskClaimSnapshot } from '../cli/mcp-server';

test('claim status uses the latest lease, expires at its exact boundary, and omits deadlines after release', () => {
  const now = 1_800_000_000_000;
  const task: ProjectMemoryFact = { key: 'project\0task-1', id: 'task-1', projectId: 'project', normalizedTopic: 'resume lease',
    category: 'task', topic: 'Resume lease', statement: 'Continue the shared task.', taskState: 'in-progress', origin: 'user',
    status: 'confirmed', evidence: [], conflictsWith: [], createdAt: now - 1, updatedAt: now - 1 };
  const claimed: ProjectTaskClaimEvent = { key: 'project\0claim-event-1', id: 'claim-event-1', projectId: 'project',
    claimId: 'claim-1', taskId: task.id, client: 'client-a', idempotencyKey: 'claim-once', action: 'claimed',
    createdAt: now - 60_000, leaseSeconds: 240, expiresAt: now + 180_000 };
  const renewal: ProjectTaskClaimEvent = { ...claimed, key: 'project\0claim-event-2', id: 'claim-event-2',
    idempotencyKey: 'renew-once', action: 'renewed', createdAt: now, leaseSeconds: 420, expiresAt: now + 420_000 };
  assert.deepEqual(deriveTaskClaimSnapshot([claimed, renewal], claimed.claimId, task, now), {
    claimStatusAtSnapshot: 'active', effectiveActionAtSnapshot: 'renewed',
    leaseExpiresAtAtSnapshot: now + 420_000, leaseSecondsAtSnapshot: 420,
  });
  const retriedOriginalClaim = deriveTaskClaimOperationSnapshot([claimed, renewal], claimed.claimId, task, now);
  assert.equal(retriedOriginalClaim.claimStatusAtSnapshot, 'active');
  assert.equal(retriedOriginalClaim.effectiveActionAtSnapshot, 'renewed');
  assert.equal(retriedOriginalClaim.expiresAt, renewal.expiresAt,
    'an idempotent retry must not return the superseded original claim expiry');
  assert.equal(retriedOriginalClaim.leaseSecondsAtSnapshot, renewal.leaseSeconds);
  assert.deepEqual(deriveTaskClaimSnapshot([claimed, { ...renewal, expiresAt: now }], claimed.claimId, task, now), {
    claimStatusAtSnapshot: 'expired', effectiveActionAtSnapshot: 'renewed',
    leaseExpiresAtAtSnapshot: now, leaseSecondsAtSnapshot: 420,
  });
  const released: ProjectTaskClaimEvent = { key: 'project\0claim-event-3', id: 'claim-event-3', projectId: 'project',
    claimId: claimed.claimId, taskId: task.id, client: 'client-a', idempotencyKey: 'release-once', action: 'released', createdAt: now + 1 };
  assert.deepEqual(deriveTaskClaimSnapshot([claimed, renewal, released], claimed.claimId, task, now), {
    claimStatusAtSnapshot: 'released', effectiveActionAtSnapshot: 'released',
  });
});
