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
  await expect(dialog.locator(`[data-memory-fact-id="${addedDecisionId}"]`)).toBeFocused();
});
