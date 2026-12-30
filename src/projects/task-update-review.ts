import type { ProjectUpdateProposal } from './memory-types';

export function projectUpdatesForProject<T extends Pick<ProjectUpdateProposal, 'projectId'>>(
  proposals: readonly T[], projectId: string | null,
): T[] {
  return projectId ? proposals.filter(proposal => proposal.projectId === projectId) : [];
}

export function projectTaskRevisionChanged(submittedRevision?: number, currentRevision?: number): boolean {
  return Number.isSafeInteger(submittedRevision) && (submittedRevision ?? 0) >= 1
    && Number.isSafeInteger(currentRevision) && (currentRevision ?? 0) >= 1
    && submittedRevision !== currentRevision;
}

export function projectUpdateIsLinkedTaskResult(
  proposal: Pick<ProjectUpdateProposal, 'category' | 'taskId' | 'claimId' | 'acceptedFactId'>,
): boolean {
  return proposal.category === 'task' && !!proposal.taskId && !!proposal.claimId
    && proposal.acceptedFactId === proposal.taskId;
}

export function projectUpdateCanRevoke(proposal: Pick<ProjectUpdateProposal,
  'category' | 'taskId' | 'claimId' | 'acceptedFactId' | 'status'>): boolean {
  return proposal.status === 'accepted' && !projectUpdateIsLinkedTaskResult(proposal);
}
