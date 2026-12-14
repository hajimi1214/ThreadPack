import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ProjectMemoryFact, ProjectTaskClaimEvent } from '../src/projects/memory-types';
import { deriveTaskClaimSnapshot } from '../cli/mcp-server';

test('claim status uses the latest lease, expires at its exact boundary, and omits deadlines after release', () => {
  const now = 1_800_000_000_000;
  const task: ProjectMemoryFact = { key: 'project\0task-1', id: 'task-1', projectId: 'project', normalizedTopic: 'resume lease',
    category: 'task', topic: 'Resume lease', statement: 'Continue the shared task.', taskState: 'in-progress', origin: 'user',
    status: 'confirmed', evidence: [], conflictsWith: [], createdAt: now - 1, updatedAt: now - 1 };
  const renewal = { action: 'renewed', expiresAt: now + 420_000, leaseSeconds: 420 } as ProjectTaskClaimEvent;
  assert.deepEqual(deriveTaskClaimSnapshot(renewal, task, now), {
    claimStatusAtSnapshot: 'active', effectiveActionAtSnapshot: 'renewed',
    leaseExpiresAtAtSnapshot: now + 420_000, leaseSecondsAtSnapshot: 420,
  });
  assert.deepEqual(deriveTaskClaimSnapshot({ ...renewal, expiresAt: now }, task, now), {
    claimStatusAtSnapshot: 'expired', effectiveActionAtSnapshot: 'renewed',
    leaseExpiresAtAtSnapshot: now, leaseSecondsAtSnapshot: 420,
  });
  assert.deepEqual(deriveTaskClaimSnapshot({ action: 'released' } as ProjectTaskClaimEvent, task, now), {
    claimStatusAtSnapshot: 'released', effectiveActionAtSnapshot: 'released',
  });
});
