import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ProjectMemoryFact, ProjectTaskClaimEvent } from '../src/projects/memory-types';
import { deriveTaskClaimOperationSnapshot, deriveTaskClaimSnapshot } from '../cli/mcp-server';

test('idempotent claim receipts use the latest renewed lease deadline', () => {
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
    leaseExpiresAtAtSnapshot: renewal.expiresAt, leaseSecondsAtSnapshot: renewal.leaseSeconds,
  });
  assert.deepEqual(deriveTaskClaimOperationSnapshot([claimed, renewal], claimed.claimId, task, now), {
    claimStatusAtSnapshot: 'active', effectiveActionAtSnapshot: 'renewed',
    leaseExpiresAtAtSnapshot: renewal.expiresAt, leaseSecondsAtSnapshot: renewal.leaseSeconds, expiresAt: renewal.expiresAt,
  });
});

test('claim status reflects exact expiry, release, task ineligibility and missing claims', () => {
  const now = 1_800_000_000_000;
  const task: ProjectMemoryFact = { key: 'project\0task-1', id: 'task-1', projectId: 'project', normalizedTopic: 'resume lease',
    category: 'task', topic: 'Resume lease', statement: 'Continue the shared task.', taskState: 'in-progress', origin: 'user',
    status: 'confirmed', evidence: [], conflictsWith: [], createdAt: now - 1, updatedAt: now - 1 };
  const claim: ProjectTaskClaimEvent = { key: 'project\0claim-event-1', id: 'claim-event-1', projectId: 'project',
    claimId: 'claim-1', taskId: task.id, client: 'client-a', idempotencyKey: 'claim-once', action: 'claimed',
    createdAt: now - 60_000, leaseSeconds: 60, expiresAt: now };
  assert.deepEqual(deriveTaskClaimSnapshot([claim], claim.claimId, task, now), { claimStatusAtSnapshot: 'expired',
    effectiveActionAtSnapshot: 'claimed', leaseExpiresAtAtSnapshot: now, leaseSecondsAtSnapshot: 60 });
  const released: ProjectTaskClaimEvent = { ...claim, key: 'project\0claim-event-2', id: 'claim-event-2',
    idempotencyKey: 'release-once', action: 'released', createdAt: now + 1 };
  assert.deepEqual(deriveTaskClaimSnapshot([claim, released], claim.claimId, task, now), {
    claimStatusAtSnapshot: 'released', effectiveActionAtSnapshot: 'released',
  });
  assert.equal(deriveTaskClaimSnapshot([claim], claim.claimId, { ...task, taskState: 'done' }, now - 1).claimStatusAtSnapshot, 'task-ineligible');
  assert.deepEqual(deriveTaskClaimOperationSnapshot([], claim.claimId, task, now), { claimStatusAtSnapshot: 'unknown' });
});
