import type { ProjectUpdateProposal } from './memory-types';

export const PROJECT_UPDATE_HISTORY_PAGE_SIZE = 25;

export function searchProjectUpdateHistory(proposals: ProjectUpdateProposal[], query: string, locale: string): ProjectUpdateProposal[] {
  const normalizedQuery = query.trim().normalize('NFKC').toLocaleLowerCase(locale);
  return proposals.filter(proposal => proposal.status !== 'pending' && proposal.status !== 'reviewing'
    && (!normalizedQuery || [proposal.topic, proposal.statement, proposal.client, proposal.id, proposal.evidenceReference,
      ...proposal.auditHistory.flatMap(entry => [entry.snapshot.topic, entry.snapshot.statement, entry.snapshot.evidenceReference])]
      .some(value => value?.normalize('NFKC').toLocaleLowerCase(locale).includes(normalizedQuery))));
}

export function paginateProjectUpdateHistory(proposals: ProjectUpdateProposal[], requestedPage: number) {
  const pageCount = Math.max(1, Math.ceil(proposals.length / PROJECT_UPDATE_HISTORY_PAGE_SIZE));
  const page = Math.min(Math.max(Number.isSafeInteger(requestedPage) ? requestedPage : 0, 0), pageCount - 1);
  const start = page * PROJECT_UPDATE_HISTORY_PAGE_SIZE;
  return { items: proposals.slice(start, start + PROJECT_UPDATE_HISTORY_PAGE_SIZE), page, pageCount };
}
