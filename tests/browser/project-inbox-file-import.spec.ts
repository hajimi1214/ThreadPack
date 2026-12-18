import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { setupLocalProjectTrust } from './helpers/project-trust';

test('a WorkBuddy inbox snapshot enters review before a user confirms its fact', async ({ page }) => {
  const marker = 'WORKBUDDY_INBOX_FILE_IMPORT_SOURCE_MARKER';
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
  await candidate.getByRole('button', { name: 'Accept as confirmed fact', exact: true }).click();
  await expect(library.locator('.memory-fact.confirmed').filter({ hasText: proposal.statement })).toBeVisible();

  const confirmedBackupDownload = page.waitForEvent('download');
  await library.getByRole('button', { name: 'Download backup', exact: true }).click();
  const confirmedBackupPath = await (await confirmedBackupDownload).path();
  expect(confirmedBackupPath).toBeTruthy();
  const confirmedRecords = (await readFile(confirmedBackupPath!, 'utf8')).split(/\r?\n/).filter(Boolean)
    .map(line => JSON.parse(line) as { type: string; data?: { status?: string; statement?: string; acceptedFactId?: string } });
  expect(confirmedRecords.some(record => record.type === 'update' && record.data?.statement === proposal.statement
    && record.data.status === 'accepted' && !!record.data.acceptedFactId)).toBe(true);
  expect(confirmedRecords.some(record => record.type === 'memory' && record.data?.statement === proposal.statement
    && record.data.status === 'confirmed')).toBe(true);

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
