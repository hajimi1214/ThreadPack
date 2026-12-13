import type { MemoryCategory, MemoryEvidence, MemoryStatus, ProjectMemoryFact } from './memory-types';

export const TERMINAL_MEMORY_STATUSES: readonly MemoryStatus[] = ['rejected', 'superseded', 'expired', 'revoked'];
export const REJECTED_TOPIC_RECONSIDERATION_REQUIRED = 'rejected-topic-reconsideration-required';
export const EXISTING_USER_FACT_CHANGE_REQUIRED = 'existing-user-fact-change-required';

export function findRejectedTopicForReconsideration(facts: readonly ProjectMemoryFact[], projectId: string,
  category: MemoryCategory, normalizedTopic: string, reconsidersId?: string): ProjectMemoryFact | undefined {
  const matching = facts.filter(fact => fact.status === 'rejected' && fact.category === category
    && fact.projectId === projectId && fact.normalizedTopic === normalizedTopic);
  if (!matching.length || matching.some(fact => fact.id === reconsidersId)) return undefined;
  return matching[0];
}

export function memoryReconsiderationTarget(facts: readonly Pick<ProjectMemoryFact, 'id' | 'reconsiders'>[],
  explicitReconsidersId?: string, updateReviewSourceId?: string): string | undefined {
  return explicitReconsidersId ?? (updateReviewSourceId
    ? facts.find(fact => fact.id === updateReviewSourceId)?.reconsiders : undefined);
}

export function findReconsiderationReviewDrafts(facts: readonly ProjectMemoryFact[],
  source: ProjectMemoryFact): ProjectMemoryFact[] {
  if (!isTerminalMemoryStatus(source.status)) return [];
  return facts.filter(fact => fact.projectId === source.projectId && fact.reconsiders === source.id
    && isEligibleForInPlaceReviewUpdate(fact));
}

export function isTerminalMemoryStatus(status: MemoryStatus): boolean {
  return TERMINAL_MEMORY_STATUSES.includes(status);
}

export function effectiveMemoryStatus(status: MemoryStatus, expiresAt: number | undefined, now = Date.now()): MemoryStatus {
  return !isTerminalMemoryStatus(status) && expiresAt !== undefined && expiresAt <= now ? 'expired' : status;
}

export function normalizeMemoryClaimText(value: string): string {
  return value.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();
}

export function sameMemoryClaimText(first: string, second: string): boolean {
  return normalizeMemoryClaimText(first) === normalizeMemoryClaimText(second);
}

export function sameMemoryClaim(first: ProjectMemoryFact, second: ProjectMemoryFact): boolean {
  return sameMemoryClaimText(first.statement, second.statement)
    && (first.taskState ?? 'unclear') === (second.taskState ?? 'unclear');
}

export function mergeUniqueMemoryEvidence(existing: readonly MemoryEvidence[], incoming: readonly MemoryEvidence[]): MemoryEvidence[] {
  const key = (item: MemoryEvidence) => item.kind === 'conversation'
    ? JSON.stringify([item.kind, item.sessionId, item.version, item.messageId, item.messageFingerprint, item.quote, item.quoteByteRange?.start, item.quoteByteRange?.end])
    : `${item.kind}\0${item.reference}\0${item.commit ?? ''}\0${item.command ?? ''}\0${item.quote}`;
  const seen = new Set(existing.map(key));
  const additions: MemoryEvidence[] = [];
  for (const item of incoming) {
    const itemKey = key(item);
    if (seen.has(itemKey)) continue;
    seen.add(itemKey);
    additions.push(item);
  }
  return additions;
}

export function findSameUserMemoryFact(facts: readonly ProjectMemoryFact[], candidate: ProjectMemoryFact): ProjectMemoryFact | undefined {
  return facts.find(fact => fact.projectId === candidate.projectId && fact.origin === 'user'
    && !isTerminalMemoryStatus(fact.status) && fact.category === candidate.category
    && fact.normalizedTopic === candidate.normalizedTopic && sameMemoryClaim(fact, candidate)
    && fact.reconsiders === candidate.reconsiders);
}

export function assertUserMemoryFactCanMergeInPlace(fact: ProjectMemoryFact): void {
  if (!isEligibleForInPlaceReviewUpdate(fact)) throw new Error(EXISTING_USER_FACT_CHANGE_REQUIRED);
}

export function canReviewMemoryStatusTransition(from: MemoryStatus, to: MemoryStatus): boolean {
  if (isTerminalMemoryStatus(from)) return false;
  if (from === to) return true;
  if (to === 'confirmed') return ['proposed', 'needs-review', 'confirmed'].includes(from);
  if (to === 'needs-review') return ['proposed', 'confirmed'].includes(from);
  if (to === 'rejected') return ['proposed', 'needs-review', 'confirmed'].includes(from);
  if (to === 'revoked') return from === 'confirmed';
  return false;
}

export function isEligibleForInPlaceReviewUpdate(fact: Pick<ProjectMemoryFact,
  'origin' | 'status' | 'confirmationEventId' | 'confirmationTrust' | 'confirmationProjectId' | 'confirmationVersion' | 'confirmationRevocationEventId'>): boolean {
  return fact.origin === 'user' && fact.status === 'needs-review'
    && ((fact.confirmationTrust === undefined || fact.confirmationTrust === 'inactive')
      && fact.confirmationEventId === undefined && fact.confirmationProjectId === undefined
      && fact.confirmationVersion === undefined && fact.confirmationRevocationEventId === undefined
      || fact.confirmationTrust === 'revoked' && !!fact.confirmationEventId && !!fact.confirmationProjectId
        && Number.isSafeInteger(fact.confirmationVersion) && !!fact.confirmationRevocationEventId);
}
