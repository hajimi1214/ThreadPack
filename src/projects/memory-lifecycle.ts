import type { MemoryCategory, MemoryStatus, ProjectMemoryFact, ProjectMemorySimilarityDecision, TaskState } from './memory-types';

export const TERMINAL_MEMORY_STATUSES: readonly MemoryStatus[] = ['rejected', 'superseded', 'expired', 'revoked'];

export function isTerminalMemoryStatus(status: MemoryStatus): boolean {
  return TERMINAL_MEMORY_STATUSES.includes(status);
}

export function effectiveMemoryStatus(status: MemoryStatus, expiresAt: number | undefined, now = Date.now()): MemoryStatus {
  return !isTerminalMemoryStatus(status) && expiresAt !== undefined && expiresAt <= now ? 'expired' : status;
}

export function memoryFactExpiresAtCommit(expiresAt: number | undefined, committedAt: number): boolean {
  return expiresAt !== undefined && expiresAt <= committedAt;
}

export function currentProjectMemorySimilarityDecision(
  fact: Pick<ProjectMemoryFact, 'id' | 'revision' | 'category' | 'taskState' | 'similarityDecisions'>,
  other: Pick<ProjectMemoryFact, 'id' | 'revision' | 'category' | 'taskState' | 'similarityDecisions'>,
): ProjectMemorySimilarityDecision | undefined {
  if (fact.category !== other.category || fact.category === 'task' && (fact.taskState ?? 'unclear') !== (other.taskState ?? 'unclear')) {
    return undefined;
  }
  const factRevision = fact.revision ?? 1;
  const otherRevision = other.revision ?? 1;
  const decisions = fact.similarityDecisions?.filter(item => item.otherFactId === other.id
    && item.factRevision === factRevision && item.otherFactRevision === otherRevision) ?? [];
  const mirroredDecisions = other.similarityDecisions?.filter(item => item.otherFactId === fact.id
    && item.factRevision === otherRevision && item.otherFactRevision === factRevision) ?? [];
  if (decisions.length !== 1 || mirroredDecisions.length !== 1) return undefined;
  const decision = decisions[0]!;
  const mirrored = mirroredDecisions[0]!;
  if (decision.decision !== mirrored.decision || decision.recordedAt !== mirrored.recordedAt
    || decision.decisionNote !== mirrored.decisionNote
    || decision.trustStatus !== mirrored.trustStatus || decision.trustEventId !== mirrored.trustEventId
    || decision.trustEventHash !== mirrored.trustEventHash || decision.trustKeyId !== mirrored.trustKeyId) return undefined;
  return decision;
}

type ExpiringMemoryFact = Pick<ProjectMemoryFact, 'id' | 'topic' | 'status' | 'expiresAt'>;

export function findExpiringMemoryFacts(
  facts: readonly ExpiringMemoryFact[], now = Date.now(), withinCalendarDays = 7,
): ExpiringMemoryFact[] {
  if (!Number.isSafeInteger(withinCalendarDays) || withinCalendarDays < 1) return [];
  const windowEnd = new Date(now);
  windowEnd.setHours(0, 0, 0, 0);
  windowEnd.setDate(windowEnd.getDate() + withinCalendarDays);
  const endTimestamp = windowEnd.getTime();
  return facts.filter(fact => fact.expiresAt !== undefined && fact.expiresAt > now
    && !isTerminalMemoryStatus(effectiveMemoryStatus(fact.status, fact.expiresAt, now))
    && fact.expiresAt < endTimestamp)
    .sort((first, second) => first.expiresAt! - second.expiresAt! || first.id.localeCompare(second.id));
}

export function normalizeMemoryClaimText(value: string): string {
  return value.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase().replace(/[.!?。！？…؟]+$/u, '');
}

export function sameMemoryClaimText(first: string, second: string): boolean {
  return normalizeMemoryClaimText(first) === normalizeMemoryClaimText(second);
}

const CLAIM_STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'been', 'by', 'can', 'for', 'from', 'in', 'is', 'it', 'may', 'must',
  'of', 'on', 'only', 'or', 'should', 'the', 'this', 'that', 'to', 'use', 'used', 'using', 'via', 'was', 'were', 'with',
]);

type MemoryClaimCandidate = Pick<ProjectMemoryFact, 'id' | 'category' | 'topic' | 'statement' | 'status' | 'taskState'>;

export interface PotentialDuplicateMemoryClaim {
  fact: MemoryClaimCandidate;
  overlap: number;
}

function memoryClaimTerms(value: string): Set<string> {
  const terms = new Set<string>();
  const words = normalizeMemoryClaimText(value).match(/[\p{L}\p{N}]+/gu) ?? [];
  for (const word of words) {
    if (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(word)) {
      const characters = Array.from(word);
      for (let index = 0; index < characters.length - 1; index++) terms.add(`cjk:${characters[index]}${characters[index + 1]}`);
    } else {
      let stem = word;
      if (stem.endsWith('ies') && stem.length > 4) stem = stem.slice(0, -3) + 'y';
      else if (stem.endsWith('s') && !stem.endsWith('ss') && !stem.endsWith('us') && stem.length > 3) stem = stem.slice(0, -1);
      if (stem.endsWith('ing') && stem.length > 5) {
        stem = stem.slice(0, -3);
        if (stem.length > 3 && stem.at(-1) === stem.at(-2)) stem = stem.slice(0, -1);
      } else if (stem.endsWith('ed') && stem.length > 4) {
        stem = stem.slice(0, -2);
        if (stem.length > 3 && stem.at(-1) === stem.at(-2)) stem = stem.slice(0, -1);
      }
      if (stem.length >= 3 && !CLAIM_STOP_WORDS.has(stem)) terms.add(stem);
    }
  }
  return terms;
}

function similarMemoryTopic(first: string, second: string): boolean {
  if (sameMemoryClaimText(first, second)) return true;
  const firstTerms = memoryClaimTerms(first);
  const secondTerms = memoryClaimTerms(second);
  if (firstTerms.size < 2 || secondTerms.size < 2) return false;
  const shared = [...firstTerms].filter(term => secondTerms.has(term)).length;
  return shared >= 1 && shared * 2 / (firstTerms.size + secondTerms.size) >= 0.35;
}

export function findPotentialDuplicateMemoryClaims(
  statement: string, category: MemoryCategory, taskState: TaskState, facts: readonly MemoryClaimCandidate[], topic = '',
): PotentialDuplicateMemoryClaim[] {
  const terms = memoryClaimTerms(statement);
  if (terms.size < 2) return [];
  return facts.flatMap(fact => {
    if (fact.category !== category || category === 'task' && (fact.taskState ?? 'unclear') !== taskState
      || sameMemoryClaimText(statement, fact.statement)) return [];
    const otherTerms = memoryClaimTerms(fact.statement);
    if (otherTerms.size < 2) return [];
    const shared = [...terms].filter(term => otherTerms.has(term)).length;
    const overlap = shared * 2 / (terms.size + otherTerms.size);
    const topicMatches = Boolean(topic.trim()) && similarMemoryTopic(topic, fact.topic);
    return shared >= 3 && overlap >= 0.62 || topicMatches && shared >= 1 && overlap >= 0.15 ? [{ fact, overlap }] : [];
  }).sort((first, second) => second.overlap - first.overlap || first.fact.id.localeCompare(second.fact.id)).slice(0, 3);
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
