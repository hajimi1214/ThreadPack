import type { ProjectUpdateAction, ProjectUpdateProposal } from './memory-types';

export const PROJECT_UPDATE_HISTORY_PAGE_SIZE = 25;

export function filterProjectUpdateHistory(proposals: ProjectUpdateProposal[], status: ProjectUpdateProposal['status'] | 'all'): ProjectUpdateProposal[] {
  return proposals.filter(proposal => proposal.status !== 'pending' && proposal.status !== 'reviewing'
    && (status === 'all' || proposal.status === status));
}

export function latestProjectUpdateRejectionNote(proposal: ProjectUpdateProposal): string | undefined {
  for (let index = proposal.auditHistory.length - 1; index >= 0; index -= 1) {
    const entry = proposal.auditHistory[index]!;
    if (entry.action === 'rejected') return entry.reviewNote;
  }
  return undefined;
}

export function searchProjectUpdateHistory(proposals: ProjectUpdateProposal[], query: string, locale: string, labels: {
  actions: Record<ProjectUpdateAction, string>; actorUser: string; actorClient: string;
  statuses: Record<'accepted' | 'rejected' | 'revoked', string>;
}): ProjectUpdateProposal[] {
  const normalizedQuery = query.trim().normalize('NFKC').toLocaleLowerCase(locale);
  const matchesQuery = (value?: string) => value?.normalize('NFKC').toLocaleLowerCase(locale).includes(normalizedQuery);
  return proposals.filter(proposal => proposal.status !== 'pending' && proposal.status !== 'reviewing'
    && (!normalizedQuery || [proposal.topic, proposal.statement, proposal.client, proposal.id, proposal.evidenceReference,
      proposal.taskId, proposal.claimId, proposal.status,
      proposal.status === 'accepted' || proposal.status === 'rejected' || proposal.status === 'revoked'
        ? labels.statuses[proposal.status] : undefined, proposal.evidenceQuote,
      ...proposal.auditHistory.flatMap(entry => [entry.action, labels.actions[entry.action], entry.actor,
        entry.actor === 'user' ? labels.actorUser : labels.actorClient, entry.clientClaim, entry.reviewNote, entry.snapshot.topic,
        entry.snapshot.statement, entry.snapshot.evidenceReference, entry.snapshot.evidenceQuote, entry.snapshot.taskId, entry.snapshot.claimId])]
      .some(matchesQuery)));
}

export function paginateProjectUpdateHistory(proposals: ProjectUpdateProposal[], requestedPage: number) {
  const pageCount = Math.max(1, Math.ceil(proposals.length / PROJECT_UPDATE_HISTORY_PAGE_SIZE));
  const page = Math.min(Math.max(Number.isSafeInteger(requestedPage) ? requestedPage : 0, 0), pageCount - 1);
  const start = page * PROJECT_UPDATE_HISTORY_PAGE_SIZE;
  return { items: proposals.slice(start, start + PROJECT_UPDATE_HISTORY_PAGE_SIZE), page, pageCount };
}
