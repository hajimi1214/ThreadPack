import type { ProjectTaskClaim } from './memory-types';

export const PROJECT_TASK_CLAIM_PAGE_SIZE = 25;

export function getNextProjectTaskClaimExpiry(claims: readonly ProjectTaskClaim[], now: number): number | null {
  let nextExpiry = Infinity;
  for (const claim of claims) {
    const expiresAt = claim.expiresAt;
    if ((claim.state === 'active' || claim.state === 'task-ineligible')
      && typeof expiresAt === 'number' && Number.isFinite(expiresAt) && expiresAt > now) {
      nextExpiry = Math.min(nextExpiry, expiresAt);
    }
  }
  return Number.isFinite(nextExpiry) ? nextExpiry : null;
}

export function getVisibleProjectTaskClaims(claims: ProjectTaskClaim[], activeOnly: boolean, now: number): ProjectTaskClaim[] {
  return activeOnly
    ? claims.filter(claim => ['active', 'task-ineligible'].includes(claim.state) && (claim.expiresAt ?? 0) > now)
    : claims;
}

export function filterProjectTaskClaims(
  claims: ProjectTaskClaim[],
  state: ProjectTaskClaim['state'] | 'all',
): ProjectTaskClaim[] {
  return state === 'all' ? claims : claims.filter(claim => claim.state === state);
}

export function searchProjectTaskClaims(claims: ProjectTaskClaim[], query: string, locale: string): ProjectTaskClaim[] {
  const normalizedQuery = query.trim().normalize('NFKC').toLocaleLowerCase(locale);
  if (!normalizedQuery) return claims;
  return claims.filter(claim => [claim.taskTopic, claim.taskStatement, claim.taskId, claim.client]
    .some(value => value?.normalize('NFKC').toLocaleLowerCase(locale).includes(normalizedQuery)));
}

export function paginateProjectTaskClaims(claims: ProjectTaskClaim[], requestedPage: number) {
  const pageCount = Math.max(1, Math.ceil(claims.length / PROJECT_TASK_CLAIM_PAGE_SIZE));
  const page = Math.min(Math.max(Number.isSafeInteger(requestedPage) ? requestedPage : 0, 0), pageCount - 1);
  const start = page * PROJECT_TASK_CLAIM_PAGE_SIZE;
  return { items: claims.slice(start, start + PROJECT_TASK_CLAIM_PAGE_SIZE), page, pageCount };
}
