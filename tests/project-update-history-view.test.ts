import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ProjectUpdateProposal } from '../src/projects/memory-types';
import {
  filterProjectUpdateHistory,
  latestProjectUpdateRejectionNote,
  paginateProjectUpdateHistory,
  PROJECT_UPDATE_HISTORY_PAGE_SIZE,
  searchProjectUpdateHistory,
} from '../src/projects/proposal-history-view';
import { dictionary } from '../src/i18n';

const historyLabels = (lang: 'en' | 'zh') => {
  const t = dictionary(lang);
  return {
    actions: { submitted: t.projectUpdateSubmitted, 'review-started': t.projectUpdateReviewStarted,
      edited: t.projectUpdateEdited, accepted: t.projectUpdateAccept, rejected: t.projectUpdateReject,
      revoked: t.projectUpdateRevocation, 'review-reopened': t.projectUpdateReopened },
    actorUser: t.projectUpdateActorUser, actorClient: t.projectUpdateActorClient,
    statuses: { accepted: t.projectUpdateHistoryFilterAccepted, rejected: t.projectUpdateHistoryFilterRejected,
      revoked: t.projectUpdateHistoryFilterRevoked },
  };
};

function proposal(id: string, status: ProjectUpdateProposal['status'], fields: Partial<ProjectUpdateProposal> = {}): ProjectUpdateProposal {
  return {
    key: `project\0${id}`,
    id,
    projectId: 'project',
    client: `client-${id}`,
    idempotencyKey: `request-${id}`,
    category: 'decision',
    topic: `Topic ${id}`,
    statement: `Statement ${id}`,
    evidenceReference: `evidence-${id}`,
    evidenceQuote: '',
    status,
    statusHistory: [],
    auditHistory: [],
    createdAt: 1,
    ...fields,
  };
}

function reopenedHistory(...reviewNotes: Array<string | undefined>): ProjectUpdateProposal['auditHistory'] {
  const snapshot = { category: 'decision' as const, topic: 'Retention', statement: 'Keep logs.', evidenceReference: '', evidenceQuote: '' };
  return reviewNotes.flatMap((reviewNote, index) => {
    const changedAt = index * 2 + 2;
    return [
      { action: 'rejected' as const, actor: 'user' as const, status: 'rejected' as const, changedAt,
        ...(reviewNote === undefined ? {} : { reviewNote }), snapshot },
      { action: 'review-reopened' as const, actor: 'user' as const, status: 'pending' as const, changedAt: changedAt + 1, snapshot },
    ];
  });
}

test('history search excludes pending and reviewing proposals while preserving completed records', () => {
  const pending = proposal('pending', 'pending');
  const reviewing = proposal('reviewing', 'reviewing');
  const accepted = proposal('accepted', 'accepted');
  const rejected = proposal('rejected', 'rejected');

  assert.deepEqual(searchProjectUpdateHistory([pending, reviewing, accepted, rejected], '', 'en', historyLabels('en')), [accepted, rejected]);
});

test('history status filter keeps only final records in source order', () => {
  const accepted = proposal('accepted', 'accepted');
  const rejected = proposal('rejected', 'rejected');
  const revoked = proposal('revoked', 'revoked');
  const pending = proposal('pending', 'pending');
  const reviewing = proposal('reviewing', 'reviewing');
  const rows = [accepted, rejected, revoked, pending, reviewing];

  assert.deepEqual(filterProjectUpdateHistory(rows, 'all'), [accepted, rejected, revoked]);
  assert.deepEqual(filterProjectUpdateHistory(rows, 'accepted'), [accepted]);
  assert.deepEqual(filterProjectUpdateHistory(rows, 'rejected'), [rejected]);
  assert.deepEqual(filterProjectUpdateHistory(rows, 'revoked'), [revoked]);
});

test('history search matches every user-visible searchable field', () => {
  const topic = proposal('topic', 'accepted', { topic: 'Backup retention' });
  const statement = proposal('statement', 'rejected', { statement: 'Keep the archive offline.' });
  const client = proposal('client', 'revoked', { client: 'ReviewBot' });
  const id = proposal('proposal-id', 'accepted');
  const evidence = proposal('evidence', 'rejected', { evidenceReference: 'ticket-4821' });
  const rejectionReason = proposal('rejection-reason', 'rejected', {
    auditHistory: [{ action: 'rejected', actor: 'user', status: 'rejected', changedAt: 1, reviewNote: 'Check the source provenance.',
      snapshot: { category: 'decision', topic: 'Retention', statement: 'Keep the archive local.', evidenceReference: '', evidenceQuote: '' } }],
  });

  assert.deepEqual(searchProjectUpdateHistory([topic, statement, client, id, evidence], 'backup', 'en', historyLabels('en')), [topic]);
  assert.deepEqual(searchProjectUpdateHistory([topic, statement, client, id, evidence], 'archive offline', 'en', historyLabels('en')), [statement]);
  assert.deepEqual(searchProjectUpdateHistory([topic, statement, client, id, evidence], 'reviewbot', 'en', historyLabels('en')), [client]);
  assert.deepEqual(searchProjectUpdateHistory([topic, statement, client, id, evidence], 'PROPOSAL-ID', 'en', historyLabels('en')), [id]);
  assert.deepEqual(searchProjectUpdateHistory([topic, statement, client, id, evidence], 'ticket-4821', 'en', historyLabels('en')), [evidence]);
  assert.deepEqual(searchProjectUpdateHistory([rejectionReason], 'source provenance', 'en', historyLabels('en')), [rejectionReason]);
});

test('history search includes edited candidate snapshots retained in audit history', () => {
  const edited = proposal('edited', 'accepted', {
    topic: 'Current topic', statement: 'Current statement', evidenceReference: 'current-reference',
    auditHistory: [{ action: 'edited', actor: 'user', status: 'accepted', changedAt: 2, snapshot: {
      category: 'decision', topic: 'Original topic', statement: 'Original statement',
      evidenceReference: 'original-reference', evidenceQuote: '',
    } }],
  });

  assert.deepEqual(searchProjectUpdateHistory([edited], 'original topic', 'en', historyLabels('en')), [edited]);
  assert.deepEqual(searchProjectUpdateHistory([edited], 'original statement', 'en', historyLabels('en')), [edited]);
  assert.deepEqual(searchProjectUpdateHistory([edited], 'original-reference', 'en', historyLabels('en')), [edited]);
});

test('history search includes visible status, audit action, actor, task links and evidence quotes', () => {
  const historical = proposal('proposal', 'revoked', {
    taskId: 'task-linked', claimId: 'claim-linked', evidenceQuote: 'current quote',
    auditHistory: [{ action: 'accepted', actor: 'mcp-client', clientClaim: 'old-client', status: 'accepted', changedAt: 3,
      snapshot: { category: 'decision', topic: 'topic', statement: 'statement', evidenceReference: 'reference',
        evidenceQuote: 'old quotation', taskId: 'historical-task', claimId: 'historical-claim' } }],
  });

  for (const query of ['revoked', 'accepted', 'mcp-client', 'old-client', 'task-linked', 'claim-linked',
    'old quotation', 'historical-task', 'historical-claim']) {
    assert.deepEqual(searchProjectUpdateHistory([historical], query, 'en', historyLabels('en')), [historical], query);
  }
  assert.deepEqual(searchProjectUpdateHistory([historical], dictionary('zh').projectUpdateAccept, 'zh', historyLabels('zh')), [historical]);
  assert.deepEqual(searchProjectUpdateHistory([historical], dictionary('zh').projectUpdateActorClient, 'zh', historyLabels('zh')), [historical]);
  assert.deepEqual(searchProjectUpdateHistory([historical], dictionary('zh').projectUpdateHistoryFilterRevoked, 'zh', historyLabels('zh')), [historical]);
});

test('reopened proposal exposes the most recent rejection reason', () => {
  const reopened = proposal('reopened', 'pending', {
    auditHistory: reopenedHistory('Earlier reason.', 'Latest reason.'),
  });

  assert.equal(latestProjectUpdateRejectionNote(reopened), 'Latest reason.');
});

test('latest rejection without a reason does not fall back to an older reason', () => {
  const reopened = proposal('reopened', 'pending', {
    auditHistory: reopenedHistory('Earlier reason.', undefined),
  });

  assert.equal(latestProjectUpdateRejectionNote(reopened), undefined);
});

test('history search trims, NFKC-normalizes and case-folds the query without reordering results', () => {
  const first = proposal('first', 'accepted', { topic: 'Restore Plan' });
  const second = proposal('second', 'rejected', { statement: 'restore the project' });
  const third = proposal('third', 'revoked', { client: 'RESTORE-BOT' });
  const unrelated = proposal('unrelated', 'accepted', { topic: 'Archive Plan' });

  assert.deepEqual(searchProjectUpdateHistory([first, second, third, unrelated], '  ＲＥＳＴＯＲＥ  ', 'en', historyLabels('en')), [first, second, third]);
});

test('history pagination keeps exact page boundaries and source order', () => {
  const rows = Array.from({ length: PROJECT_UPDATE_HISTORY_PAGE_SIZE * 2 + 1 }, (_, index) => proposal(`row-${index}`, 'accepted'));

  assert.deepEqual(paginateProjectUpdateHistory(rows, 0), {
    items: rows.slice(0, PROJECT_UPDATE_HISTORY_PAGE_SIZE), page: 0, pageCount: 3,
  });
  assert.deepEqual(paginateProjectUpdateHistory(rows, 1), {
    items: rows.slice(PROJECT_UPDATE_HISTORY_PAGE_SIZE, PROJECT_UPDATE_HISTORY_PAGE_SIZE * 2), page: 1, pageCount: 3,
  });
  assert.deepEqual(paginateProjectUpdateHistory(rows, 2), {
    items: rows.slice(PROJECT_UPDATE_HISTORY_PAGE_SIZE * 2), page: 2, pageCount: 3,
  });
});

test('history pagination clamps negative, invalid and overflow pages', () => {
  const rows = Array.from({ length: PROJECT_UPDATE_HISTORY_PAGE_SIZE + 1 }, (_, index) => proposal(`row-${index}`, 'accepted'));

  assert.deepEqual(paginateProjectUpdateHistory(rows, -1), {
    items: rows.slice(0, PROJECT_UPDATE_HISTORY_PAGE_SIZE), page: 0, pageCount: 2,
  });
  assert.deepEqual(paginateProjectUpdateHistory(rows, Number.NaN), {
    items: rows.slice(0, PROJECT_UPDATE_HISTORY_PAGE_SIZE), page: 0, pageCount: 2,
  });
  assert.deepEqual(paginateProjectUpdateHistory(rows, 99), {
    items: [rows.at(-1)], page: 1, pageCount: 2,
  });
});

test('empty history pagination returns one empty page', () => {
  assert.deepEqual(paginateProjectUpdateHistory([], 7), { items: [], page: 0, pageCount: 1 });
});
