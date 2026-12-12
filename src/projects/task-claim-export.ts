import type { ProjectTaskClaim } from './memory-types';

export interface TaskClaimExportInput {
  project: { id: string; name: string };
  claims: readonly ProjectTaskClaim[];
  scope: 'recent' | 'full';
  taskFilter?: string;
  exportedAt?: number;
}

export function buildTaskClaimExport({ project, claims, scope, taskFilter, exportedAt = Date.now() }: TaskClaimExportInput): string {
  const records = claims.filter(claim => claim.projectId === project.id)
    .sort((first, second) => second.claimedAt - first.claimedAt || first.eventId.localeCompare(second.eventId))
    .map(claim => ({
      eventId: claim.eventId,
      claimId: claim.claimId,
      taskId: claim.taskId,
      ...(claim.taskTopic !== undefined ? { taskTopic: claim.taskTopic } : {}),
      ...(claim.taskStatement !== undefined ? { taskStatement: claim.taskStatement } : {}),
      client: claim.client,
      action: claim.action,
      state: claim.state,
      claimedAt: claim.claimedAt,
      ...(claim.releasedAt !== undefined ? { releasedAt: claim.releasedAt } : {}),
      ...(claim.leaseSeconds !== undefined ? { leaseSeconds: claim.leaseSeconds } : {}),
      ...(claim.expiresAt !== undefined ? { expiresAt: claim.expiresAt } : {}),
      ...(claim.releasedBy !== undefined ? { releasedBy: claim.releasedBy } : {}),
    }));

  return `${JSON.stringify({
    format: 'threadpack-task-claim-history',
    version: 1,
    exportedAt,
    scope,
    ...(taskFilter ? { taskFilter } : {}),
    project: { id: project.id, name: project.name },
    trustBoundary: 'Client labels are unverified coordination metadata. Claims and leases do not verify identity or prove task progress or completion.',
    claims: records,
  }, null, 2)}\n`;
}
