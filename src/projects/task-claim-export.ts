import type { ProjectTaskClaim } from './memory-types';

export interface TaskClaimExportInput {
  project: { id: string; name: string };
  claims: readonly ProjectTaskClaim[];
  scope: 'recent' | 'full';
  taskFilter?: string;
  filteredView?: boolean;
  exportedAt?: number;
}

export function taskClaimHistoryFilename(projectId: string, extension: 'json' | 'md', taskFilter?: string): string {
  const projectPrefix = projectId.slice(0, 8);
  if (!taskFilter) return `threadpack-task-claims-${projectPrefix}.${extension}`;

  const readableId = taskFilter.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'task';
  let hash = 14695981039346656037n;
  for (let index = 0; index < taskFilter.length; index += 1) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(taskFilter.charCodeAt(index))) * 1099511628211n);
  }
  return `threadpack-task-claims-${projectPrefix}-task-${readableId}-${hash.toString(16).padStart(16, '0')}.${extension}`;
}

export function buildTaskClaimExport({ project, claims, scope, taskFilter, filteredView = false, exportedAt = Date.now() }: TaskClaimExportInput): string {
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
    filteredView,
    ...(taskFilter ? { taskFilter } : {}),
    project: { id: project.id, name: project.name },
    trustBoundary: 'Client labels are unverified coordination metadata. Claims and leases do not verify identity or prove task progress or completion.',
    claims: records,
  }, null, 2)}\n`;
}
