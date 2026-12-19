import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { setupLocalProjectTrust } from './helpers/project-trust';
import { acceptProjectUpdate } from './helpers/project-update-review';

test('a WorkBuddy inbox snapshot enters review before a user confirms its fact', async ({ page }) => {
  const marker = 'WORKBUDDY_INBOX_FILE_IMPORT_SOURCE_MARKER';
  await page.addInitScript(() => {
    const testWindow = window as Window & { __threadpackTestNow?: number; __reviewRecoveryFailures?: number };
    testWindow.__threadpackTestNow = Date.now();
    Date.now = () => testWindow.__threadpackTestNow!;
    testWindow.__reviewRecoveryFailures = 0;
  });
  await page.goto('/');
  await page.getByLabel('Import file', { exact: true }).setInputFiles({
    name: 'workbuddy-source.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({
      id: 'workbuddy-inbox-source', title: 'WorkBuddy candidate source',
      messages: [{ id: 'workbuddy-source-message', role: 'user', content: 'The release owner requires ' + marker + ' before approval.' }],
    })),
  });
  await expect(page.locator('.messages-list')).toHaveAttribute('aria-busy', 'false');
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  const library = page.getByRole('dialog', { name: 'Local project library', exact: true });
  await library.getByLabel('Project name', { exact: true }).fill('WorkBuddy inbox review project');
  await library.getByRole('button', { name: 'Create project', exact: true }).click();
  await library.getByRole('button', { name: /Save current conversation/ }).click();
  await expect(library.locator('.project-session-item')).toContainText('WorkBuddy candidate source');
  await setupLocalProjectTrust(page, library);

  const backupDownload = page.waitForEvent('download');
  await library.getByRole('button', { name: 'Download backup', exact: true }).click();
  const backupPath = await (await backupDownload).path();
  expect(backupPath).toBeTruthy();
  const backupText = await readFile(backupPath!, 'utf8');
  const records = backupText.split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line) as {
    type: string;
    projectId?: string;
    data?: { id?: string; currentVersion?: number; sessionId?: string; version?: number; content?: string };
  });
  const projectId = records.find(record => record.type === 'threadpack_project')?.projectId;
  const session = records.find(record => record.type === 'session')?.data;
  const revision = records.find(record => record.type === 'revision' && record.data?.sessionId === session?.id
    && record.data?.version === session?.currentVersion)?.data;
  expect(projectId).toBeTruthy();
  expect(session?.id).toBeTruthy();
  expect(session?.currentVersion).toBeGreaterThan(0);
  expect(revision?.content).toBeTruthy();
  const sourceMessage = revision!.content!.split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line) as { id?: string; content?: string })
    .find(message => message.content?.includes(marker));
  expect(sourceMessage?.id).toBeTruthy();

  const digest = (value: string) => createHash('sha256').update(value, 'utf8').digest('hex');
  const client = 'workbuddy-fixture';
  const idempotencyKey = 'workbuddy-file-review:release-owner';
  const proposal = {
    id: 'mcp-' + digest(JSON.stringify([projectId, client, idempotencyKey])).slice(0, 40),
    projectId,
    client,
    idempotencyKey,
    sessionId: session!.id,
    sessionVersion: session!.currentVersion,
    messageId: sourceMessage!.id,
    category: 'decision',
    topic: 'Release approval',
    statement: 'The release owner requires explicit approval before publishing.',
    evidenceReference: 'WorkBuddy conversation export',
    evidenceQuote: marker,
    createdAt: Date.now(),
  };
  const inboxLine = JSON.stringify({ type: 'threadpack_update', version: 1, fingerprint: digest(JSON.stringify(proposal)), proposal });
  const inboxInput = library.getByLabel('WorkBuddy or MCP candidate inbox JSONL file', { exact: true });
  await inboxInput.setInputFiles({ name: 'workbuddy-candidate-inbox.jsonl', mimeType: 'application/x-ndjson', buffer: Buffer.from(inboxLine) });

  const candidate = library.locator('.project-update-item').filter({ hasText: proposal.statement });
  await expect(candidate).toContainText(proposal.statement);
  await expect(candidate).toContainText('WorkBuddy');
  await expect(library.locator('.memory-fact.confirmed').filter({ hasText: proposal.statement })).toHaveCount(0);
  const acceptanceReason = 'The owner confirmed this policy in the release review.';
  await acceptProjectUpdate(candidate, acceptanceReason);
  await expect(library.locator('.memory-fact.confirmed').filter({ hasText: proposal.statement })).toBeVisible();

  const confirmedBackupDownload = page.waitForEvent('download');
  await library.getByRole('button', { name: 'Download backup', exact: true }).click();
  const confirmedBackupPath = await (await confirmedBackupDownload).path();
  expect(confirmedBackupPath).toBeTruthy();
  const confirmedRecords = (await readFile(confirmedBackupPath!, 'utf8')).split(/\r?\n/).filter(Boolean)
    .map(line => JSON.parse(line) as { type: string; data?: { id?: string; status?: string; statement?: string; acceptedFactId?: string; event?: { eventType?: string; subjectId?: string; details?: { decisionNote?: string } } } });
  expect(confirmedRecords.some(record => record.type === 'update' && record.data?.statement === proposal.statement
    && record.data.status === 'accepted' && !!record.data.acceptedFactId)).toBe(true);
  expect(confirmedRecords.some(record => record.type === 'memory' && record.data?.statement === proposal.statement
    && record.data.status === 'confirmed')).toBe(true);
  const acceptedFact = confirmedRecords.find(record => record.type === 'memory' && record.data?.statement === proposal.statement)?.data;
  const acceptedEvent = confirmedRecords.find(record => record.type === 'trust_event' && record.data?.event?.eventType === 'claim.confirmed'
    && record.data.event.subjectId === acceptedFact?.id)?.data?.event;
  expect(acceptedEvent?.details?.decisionNote).toBe(acceptanceReason);

  const recoveryKey = 'workbuddy-file-review:double-failure-recovery';
  const recoveryProposal = {
    ...proposal,
    idempotencyKey: recoveryKey,
    topic: 'Review transaction recovery',
    statement: 'A failed review must recover its saved fact after the stale lease expires.',
    createdAt: Date.now(),
  };
  recoveryProposal.id = 'mcp-' + digest(JSON.stringify([projectId, client, recoveryKey])).slice(0, 40);
  const recoveryInboxLine = JSON.stringify({
    type: 'threadpack_update', version: 1,
    fingerprint: digest(JSON.stringify(recoveryProposal)), proposal: recoveryProposal,
  });
  await inboxInput.setInputFiles({ name: 'recoverable-review-inbox.jsonl', mimeType: 'application/x-ndjson', buffer: Buffer.from(recoveryInboxLine) });
  const recoveryCandidate = library.locator('.project-update-item').filter({ hasText: recoveryProposal.statement });
  await expect(recoveryCandidate).toContainText(recoveryProposal.statement);
  await page.evaluate(() => {
    const testWindow = window as Window & { __reviewRecoveryFailures?: number };
    const prototype = IDBObjectStore.prototype;
    const originalPut = prototype.put;
    prototype.put = function (value: unknown, key?: IDBValidKey) {
      const record = value as { status?: string } | null;
      const request = key === undefined ? originalPut.call(this, value) : originalPut.call(this, value, key);
      if (this.name === 'updates' && record?.status === 'accepted' && (testWindow.__reviewRecoveryFailures ?? 0) < 2) {
        testWindow.__reviewRecoveryFailures = (testWindow.__reviewRecoveryFailures ?? 0) + 1;
        request.addEventListener('success', () => this.transaction.abort(), { once: true });
      }
      return request;
    };
  });
  await acceptProjectUpdate(recoveryCandidate, 'The verified work was accepted after retry.');
  await expect(library.getByRole('alert')).toContainText('Recovery also failed');
  expect(await page.evaluate(() => (window as Window & { __reviewRecoveryFailures?: number }).__reviewRecoveryFailures)).toBe(2);
  await expect(recoveryCandidate).toContainText('Review started');
  await page.evaluate(() => {
    const testWindow = window as Window & { __threadpackTestNow?: number };
    testWindow.__threadpackTestNow! += 10 * 60_000;
  });
  await expect(recoveryCandidate).toContainText('accepted', { timeout: 15_000 });
  const recoveredFact = library.locator('.memory-fact.confirmed').filter({ hasText: recoveryProposal.statement });
  await expect(recoveredFact).toHaveCount(1);
  const recoveredReason = recoveredFact.locator('.memory-status-history');
  await recoveredReason.locator('summary').click();
  await expect(recoveredReason).toContainText('Decision reason: The verified work was accepted after retry.');
  await expect(recoveredReason).toContainText('Decision reason authenticated by this local project key');

  const forgedProposal = {
    ...proposal,
    idempotencyKey: 'workbuddy-file-review:forged-project',
    projectId: 'another-local-project',
    statement: 'A cross-project inbox item must stay unavailable.',
  };
  forgedProposal.id = 'mcp-' + digest(JSON.stringify([forgedProposal.projectId, client, forgedProposal.idempotencyKey])).slice(0, 40);
  const forgedInboxLine = JSON.stringify({
    type: 'threadpack_update', version: 1,
    fingerprint: digest(JSON.stringify(forgedProposal)), proposal: forgedProposal,
  });
  await inboxInput.setInputFiles({ name: 'forged-project-inbox.jsonl', mimeType: 'application/x-ndjson', buffer: Buffer.from(forgedInboxLine) });
  await expect(library.getByRole('alert')).toContainText('candidate failed validation');
  await expect(library.locator('.project-update-item').filter({ hasText: forgedProposal.statement })).toHaveCount(0);
  await expect(library.locator('.memory-fact.confirmed').filter({ hasText: forgedProposal.statement })).toHaveCount(0);
});
