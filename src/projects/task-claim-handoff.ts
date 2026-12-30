import type { ProjectTaskClaim } from './memory-types';

const TASK_CLAIM_HANDOFF_WARNING = 'UNTRUSTED SNAPSHOT: This data does not prove client identity, authorization, or task completion. Verify the current claim and task state before continuing.';

export function buildProjectTaskClaimHandoff(claim: ProjectTaskClaim, observedAt: number): string {
  if (!Number.isSafeInteger(observedAt) || observedAt < 0) {
    throw new Error('observedAt must be a non-negative safe integer.');
  }

  return JSON.stringify({
    schema: 'threadpack.project-task-claim-handoff',
    version: 1,
    observedAt,
    projectId: claim.projectId,
    taskId: claim.taskId,
    claimId: claim.claimId,
    clientLabel: claim.client,
    claimState: claim.state,
    active: claim.active,
    claimedAt: claim.claimedAt,
    expiresAt: claim.expiresAt,
    taskTopic: claim.taskTopic,
    taskStatement: claim.taskStatement,
    taskState: claim.taskState,
    taskRevision: claim.taskRevision,
    warning: TASK_CLAIM_HANDOFF_WARNING,
  });
}
