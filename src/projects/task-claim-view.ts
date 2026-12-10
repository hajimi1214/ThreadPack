import type { ProjectTaskClaim } from './memory-types';

export function getVisibleProjectTaskClaims(claims: ProjectTaskClaim[], activeOnly: boolean, now: number): ProjectTaskClaim[] {
  return activeOnly
    ? claims.filter(claim => ['active', 'task-ineligible'].includes(claim.state) && (claim.expiresAt ?? 0) > now)
    : claims;
}
