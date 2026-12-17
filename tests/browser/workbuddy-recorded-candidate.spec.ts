import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { setupLocalProjectTrust } from './helpers/project-trust';

test.use({ serviceWorkers: 'block' });

test('the recorded WorkBuddy candidate is reviewed and accepted after its v8 backup is restored', async ({ page }) => {
  test.setTimeout(120_000);
  const backup = await readFile(resolve('docs/release/evidence/ultimate-stage6/workbuddy-stage6-synthetic-project-v8.jsonl'));
  const inbox = await readFile(resolve('docs/release/evidence/ultimate-stage6/workbuddy-stage6-write-inbox.jsonl'));
  const sourceHeader = JSON.parse(backup.toString('utf8').split(/\r?\n/, 1)[0]!) as { projectId?: string };
  const recorded = JSON.parse(inbox.toString('utf8').trim()) as {
    type: string;
    proposal: { projectId: string; statement: string; evidenceQuote: string; sessionId: string };
  };

  expect(sourceHeader.projectId).toBe('synthetic-project-stage6-workbuddy');
  expect(recorded.type).toBe('threadpack_update');
  expect(recorded.proposal.projectId).toBe(sourceHeader.projectId);

  await page.goto('/');
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  const library = page.getByRole('dialog', { name: 'Local project library', exact: true });
  await expect(library.locator('.project-list')).toHaveAttribute('aria-busy', 'false');

  const restoreChooser = page.waitForEvent('filechooser');
  await library.locator('.project-library-heading').getByRole('button', { name: 'Restore backup', exact: true }).click();
  await (await restoreChooser).setFiles({ name: 'workbuddy-stage6-synthetic-project-v8.jsonl',
    mimeType: 'application/x-ndjson', buffer: backup });
  const review = library.getByRole('region', { name: 'Review backup before restoring', exact: true });
  await expect(review).toContainText('Synthetic ThreadPack WorkBuddy Test');
  await expect(review.locator('.project-backup-preflight')).toContainText('Version 8');
  await review.getByRole('button', { name: 'Restore as a separate project', exact: true }).click();
  await expect(library.getByRole('status').filter({ hasText: 'The backup was restored and validated as a separate project.' })).toBeVisible();

  const restoredProjectId = await library.locator('.project-list-item[aria-pressed=\"true\"]').getAttribute('data-project-id');
  expect(restoredProjectId).toBeTruthy();
  expect(restoredProjectId).not.toBe(sourceHeader.projectId);

  const inboxChooser = page.waitForEvent('filechooser');
  await library.locator('.project-update-inbox button.button').filter({ hasText: 'Import inbox file' }).click();
  await (await inboxChooser).setFiles({ name: 'workbuddy-stage6-write-inbox.jsonl',
    mimeType: 'application/x-ndjson', buffer: inbox });

  const candidate = library.locator('.project-update-item').filter({ hasText: recorded.proposal.statement });
  await expect(candidate).toBeVisible();
  await expect(candidate).toContainText('workbuddy-stage6');
  const reviewList = library.locator('.project-update-list').filter({ hasText: recorded.proposal.statement });
  await expect(reviewList.getByRole('heading', { name: 'Candidate updates', exact: true })).toBeVisible();
  await expect(candidate).toContainText(recorded.proposal.evidenceQuote);
  await expect(candidate).toContainText(recorded.proposal.sessionId);
  await expect(candidate.getByRole('button', { name: 'Accept as confirmed fact', exact: true })).toBeVisible();
  await expect(candidate.getByRole('button', { name: 'Reject', exact: true })).toBeVisible();
  await expect(reviewList.locator('.project-update-item')).toHaveCount(1);
  await setupLocalProjectTrust(page, library);

  await candidate.getByRole('button', { name: 'Accept as confirmed fact', exact: true }).click();
  const auditHistory = library.locator('.project-update-list[aria-label="Update audit history"]')
    .filter({ hasText: recorded.proposal.statement });
  const viewFact = auditHistory.getByRole('button', { name: 'View linked fact', exact: true });
  await expect(viewFact).toBeVisible();
  await expect(auditHistory).toContainText('accepted');

  const acceptedFact = await page.evaluate(async ({ statement, projectId }) => {
    const request = indexedDB.open('threadpack-project-library');
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const transaction = db.transaction(['updates', 'memory'], 'readonly');
      const records = await new Promise<{ statement: string; status: string; acceptedFactId?: string }[]>((resolve, reject) => {
        const read = transaction.objectStore('updates').getAll();
        read.onsuccess = () => resolve(read.result);
        read.onerror = () => reject(read.error);
      });
      const proposal = records.find(record => record.statement === statement && record.status === 'accepted');
      if (!proposal?.acceptedFactId) return undefined;
      const fact = await new Promise<{ projectId: string; evidence: { sourceProjectId?: string; bindingStatus?: string }[] } | undefined>((resolve, reject) => {
        const read = transaction.objectStore('memory').get(projectId + String.fromCharCode(0) + proposal.acceptedFactId);
        read.onsuccess = () => resolve(read.result);
        read.onerror = () => reject(read.error);
      });
      return fact ? { id: proposal.acceptedFactId, projectId: fact.projectId, evidence: fact.evidence } : undefined;
    } finally { db.close(); }
  }, { statement: recorded.proposal.statement, projectId: restoredProjectId! });
  expect(acceptedFact).toBeTruthy();
  expect(acceptedFact!.projectId).toBe(restoredProjectId);
  expect(acceptedFact!.evidence).toHaveLength(1);
  expect(acceptedFact!.evidence[0]!.sourceProjectId).toBe(sourceHeader.projectId);
  expect(acceptedFact!.evidence[0]!.bindingStatus).toBe('source_matched');
  const confirmedFact = library.locator('.memory-fact[data-fact-id="' + acceptedFact!.id + '"]');
  await expect(confirmedFact).toBeVisible();
  await expect(confirmedFact).toContainText('Confirmed');
  await expect(confirmedFact).toContainText(recorded.proposal.statement);
});
