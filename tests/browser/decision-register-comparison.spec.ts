import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test.use({ serviceWorkers: 'block' });

async function openProjectMemory(page: import('@playwright/test').Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Local project library', exact: true });
  await expect(dialog.locator('.project-list')).toHaveAttribute('aria-busy', 'false');
  await dialog.getByLabel('Project name', { exact: true }).fill('Decision register comparison');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'Add fact', exact: true })).toBeVisible();
  return dialog;
}

async function addDecision(dialog: import('@playwright/test').Locator, topic: string, statement: string) {
  await dialog.getByRole('button', { name: 'Add fact', exact: true }).click();
  const form = dialog.locator('.memory-form');
  await form.locator('select').nth(0).selectOption('decision');
  await form.locator('input').nth(0).fill(topic);
  await form.locator('textarea').nth(0).fill(statement);
  await form.locator('select').nth(1).selectOption('user');
  await form.getByRole('button', { name: 'Save for review', exact: true }).click();
  await expect(dialog.getByText(statement, { exact: true })).toBeVisible();
}

test('decision register comparison detects an unchanged and then changed local snapshot', async ({ page }, testInfo) => {
  const dialog = await openProjectMemory(page);
  await addDecision(dialog, 'Release evidence', 'Keep the first release decision in review.');

  const downloadPromise = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Export decision register (JSON)', exact: true }).click();
  const download = await downloadPromise;
  const savedPath = testInfo.outputPath('decision-register-comparison.json');
  await download.saveAs(savedPath);
  const registerBytes = await readFile(savedPath);
  const registerFile = { name: 'decision-register-before-change.json', mimeType: 'application/json', buffer: registerBytes };
  const compareInput = dialog.getByLabel('Compare prior export (JSON)', { exact: true });

  await compareInput.setInputFiles(registerFile);
  await expect(dialog.getByRole('status')).toHaveText(/same local project-memory snapshot key/i);
  await expect(dialog.locator('.memory-decision-register-exported-at')).toContainText('selected file states it was exported');
  await expect(compareInput).toHaveValue('');

  await addDecision(dialog, 'Rollback owner', 'Name a rollback owner before release.');
  await expect(dialog.locator('.memory-unverified-note[role="status"]')).toHaveCount(0);
  const currentDownloadPromise = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Export decision register (JSON)', exact: true }).click();
  const currentDownload = await currentDownloadPromise;
  const currentPath = testInfo.outputPath('decision-register-current.json');
  await currentDownload.saveAs(currentPath);
  const previousRegister = JSON.parse(registerBytes.toString('utf8'));
  const currentRegister = JSON.parse(await readFile(currentPath, 'utf8'));
  expect(currentRegister.sourceProjection.stateKey).not.toBe(previousRegister.sourceProjection.stateKey);
  const addedDecisionId = currentRegister.decisions.find((decision: { topic: string }) => decision.topic === 'Rollback owner')?.id;
  expect(addedDecisionId).toBeTruthy();
  await compareInput.setInputFiles(registerFile);
  await expect(dialog.getByRole('status')).toHaveText(/project-memory snapshot differs from this export.*1 added, 0 changed, 0 removed/i);
  const addedDetail = dialog.locator('.memory-decision-register-details li').filter({ hasText: 'Added decision: Rollback owner' });
  await expect(addedDetail).toContainText('Added decision: Rollback owner');
  await addedDetail.getByRole('button', { name: 'Open related decision memory', exact: true }).click();
  const addedFact = dialog.locator(`[data-memory-fact-id="${addedDecisionId}"]`);
  await expect(addedFact).toBeFocused();
  await addedFact.getByRole('button', { name: 'Reject', exact: true }).click();
  await dialog.getByRole('button', { name: 'Confirm rejection', exact: true }).click();
  await expect(addedFact).toContainText('Rejected');
  await compareInput.setInputFiles({ name: 'decision-register-before-rejection.json', mimeType: 'application/json',
    buffer: await readFile(currentPath) });
  await expect(dialog.getByRole('status')).toHaveText(/project-memory snapshot differs from this export.*0 added, 1 changed, 0 removed/i);
  const changedDetail = dialog.locator('.memory-decision-register-details li').filter({ hasText: 'Changed decision: Rollback owner' });
  await expect(changedDetail).toContainText('Changed decision: Rollback owner');
  const beforeAfterText = await changedDetail.locator('small').innerText();
  expect(beforeAfterText).toContain('Before: Needs review /');
  expect(beforeAfterText).toContain('Now: Rejected /');
  expect(beforeAfterText.split('Name a rollback owner before release.')).toHaveLength(3);
  const comparisonDownloadPromise = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Download comparison receipt (JSON)', exact: true }).click();
  const comparisonDownload = await comparisonDownloadPromise;
  const comparisonPath = testInfo.outputPath('decision-register-comparison-receipt.json');
  await comparisonDownload.saveAs(comparisonPath);
  const comparisonReceipt = JSON.parse(await readFile(comparisonPath, 'utf8'));
  expect(comparisonReceipt.format).toBe('threadpack-decision-register-comparison');
  expect(comparisonReceipt.status).toBe('changed');
  expect(comparisonReceipt.counts).toEqual({ added: 0, changed: 1, removed: 0 });
  expect(comparisonReceipt.details.changed[0].previousStatement).toBe('Name a rollback owner before release.');
  expect(comparisonReceipt.comparisonBoundary).toContain('unverified data');
  await changedDetail.getByRole('button', { name: 'Open related decision memory', exact: true }).click();
  await expect(addedFact).toBeFocused();
  const registerWithMissingDecision = { ...currentRegister, decisions: [...currentRegister.decisions, {
    ...currentRegister.decisions[0], id: '00000000-0000-4000-8000-000000000001', topic: 'Removed from current project',
  }] };
  await expect(compareInput).toBeEnabled();
  await compareInput.setInputFiles({ name: 'decision-register-with-removed-row.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(registerWithMissingDecision)) });
  await expect(dialog.getByRole('status')).toHaveText(/project-memory snapshot differs from this export.*0 added, 1 changed, 1 removed/i);
  const removedDetail = dialog.locator('.memory-decision-register-details li').filter({ hasText: 'Removed decision: Removed from current project' });
  await expect(removedDetail).toContainText('This decision is no longer present in the current project.');
  await expect(removedDetail.getByRole('button', { name: 'Open related decision memory', exact: true })).toHaveCount(0);
});
