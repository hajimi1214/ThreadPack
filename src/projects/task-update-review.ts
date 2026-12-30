import type { ProjectTaskClaim, ProjectTaskClaimState, ProjectUpdateProposal } from './memory-types';

export function projectTaskRevisionChanged(submittedRevision?: number, currentRevision?: number): boolean {
  return Number.isSafeInteger(submittedRevision) && (submittedRevision ?? 0) >= 1
    && Number.isSafeInteger(currentRevision) && (currentRevision ?? 0) >= 1
    && submittedRevision !== currentRevision;
}

export function projectUpdateTaskLeaseState(
  proposal: Pick<ProjectUpdateProposal, 'category' | 'taskId' | 'claimId' | 'client' | 'status'>,
  claims: readonly Pick<ProjectTaskClaim, 'claimId' | 'taskId' | 'client' | 'state'>[],
): Extract<ProjectTaskClaimState, 'expired' | 'released' | 'superseded' | 'task-ineligible'> | undefined {
  if (proposal.category !== 'task' || !proposal.taskId || !proposal.claimId
    || proposal.status !== 'pending' && proposal.status !== 'reviewing') return undefined;
  const claim = claims.find(item => item.claimId === proposal.claimId && item.taskId === proposal.taskId && item.client === proposal.client);
  return claim?.state === 'expired' || claim?.state === 'released' || claim?.state === 'superseded' || claim?.state === 'task-ineligible'
    ? claim.state : undefined;
}

export function projectUpdateTaskResultCanAccept(
  proposal: Pick<ProjectUpdateProposal, 'category' | 'taskId' | 'claimId' | 'client' | 'status' | 'taskRevision'>,
  claims: readonly Pick<ProjectTaskClaim, 'claimId' | 'taskId' | 'client' | 'state' | 'taskRevision'>[],
): boolean {
  if (projectUpdateTaskLeaseState(proposal, claims) === 'task-ineligible') return false;
  if (proposal.category !== 'task' || !proposal.taskId || !proposal.claimId) return true;
  const claim = claims.find(item => item.claimId === proposal.claimId && item.taskId === proposal.taskId && item.client === proposal.client);
  return !claim || !projectTaskRevisionChanged(proposal.taskRevision, claim.taskRevision);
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
