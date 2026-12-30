import type { ProjectTaskClaimEvent } from './memory-types';

export const TASK_CLAIM_CLOCK_SKEW_MS = 5_000;

export function isPlausibleTaskClaimTimestamp(value: unknown, now: number): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0 && (value as number) <= now + TASK_CLAIM_CLOCK_SKEW_MS;
}

export function isProjectTaskClaimActiveAt(event: Pick<ProjectTaskClaimEvent, 'action' | 'createdAt' | 'leaseSeconds' | 'expiresAt'>,
  now: number): boolean {
  return (event.action === 'claimed' || event.action === 'renewed')
    && Number.isSafeInteger(event.createdAt) && event.createdAt >= 0 && event.createdAt <= now
    && Number.isSafeInteger(event.leaseSeconds) && (event.leaseSeconds as number) >= 60 && (event.leaseSeconds as number) <= 900
    && Number.isSafeInteger(event.expiresAt)
    && event.expiresAt === event.createdAt + (event.leaseSeconds as number) * 1000 && (event.expiresAt as number) > now;
}

export function selectTaskClaimEventsForSnapshot(events: ProjectTaskClaimEvent[], now: number, historyLimit = 100): ProjectTaskClaimEvent[] {
  const latest = new Map<string, ProjectTaskClaimEvent>();
  for (const event of [...events].sort((first, second) => first.createdAt - second.createdAt || first.id.localeCompare(second.id))) {
    latest.set(event.claimId, event);
  }
  const activeIds = new Set([...latest.values()].filter(event => isProjectTaskClaimActiveAt(event, now)).map(event => event.id));
  const newestFirst = [...events].sort((first, second) => second.createdAt - first.createdAt || second.id.localeCompare(first.id));
  const active = newestFirst.filter(event => activeIds.has(event.id));
  const history = newestFirst.filter(event => !activeIds.has(event.id)).slice(0, Math.max(0, historyLimit - active.length));
  return [...active, ...history];
}
