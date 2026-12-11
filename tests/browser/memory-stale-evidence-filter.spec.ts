import { test, expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

async function importConversation(page: Page, name: string, content: string) {
  await page.getByLabel('Import file', { exact: true }).setInputFiles({
    name,
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({
      id: 'memory-session',
      title: 'Runtime decisions',
      messages: [{ id: 'user-evidence', role: 'user', content }],
    })),
  });
  await expect(page.locator('.messages-list')).toHaveAttribute('aria-busy', 'false');
}

async function openProjectMemory(page: Page) {
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Local project library', exact: true });
  await expect(dialog.locator('.project-list')).toHaveAttribute('aria-busy', 'false');
  if (!await dialog.locator('.project-list-item').count()) {
    await dialog.getByLabel('Project name', { exact: true }).first().fill('Memory project');
    await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  }
  await expect(dialog.getByRole('button', { name: 'Add fact', exact: true })).toBeVisible();
  return dialog;
}

async function saveCurrentSession(dialog: Locator, version: number) {
  await expect(dialog.getByRole('button', { name: /Save current conversation/ })).toBeVisible();
  await dialog.getByRole('button', { name: /Save current conversation/ }).click();
  await expect(dialog.locator('.project-session-item')).toContainText(`v${version}`);
}

async function addConversationFact(dialog: Locator, topic: string, statement: string, quote: string, version: number) {
  await dialog.getByRole('button', { name: 'Add fact', exact: true }).click();
  const form = dialog.locator('.memory-form');
  await form.locator('input').nth(0).fill(topic);
  await form.locator('textarea').nth(0).fill(statement);

  const session = form.locator('select').nth(2);
  await expect(session).toContainText('Runtime decisions');
  const sessionOption = session.locator('option').filter({ hasText: 'Runtime decisions' }).first();
  const sessionId = await sessionOption.getAttribute('value');
  expect(sessionId).toBeTruthy();
  await session.selectOption(sessionId!);
  const versionSelect = form.locator('select').nth(3);
  await expect(versionSelect.locator(`option[value="${version}"]`)).toBeAttached();
  await versionSelect.selectOption(String(version));
  const message = form.locator('select').nth(4);
  await expect(message.locator('option[data-message-id="message-1"]')).toBeAttached();
  await message.selectOption('message-1');
  await form.locator('textarea').nth(1).fill(quote);
  await form.getByRole('button', { name: 'Save for review', exact: true }).click();

  const fact = dialog.locator('.memory-fact.needs-review').filter({ hasText: statement });
  await expect(fact).toBeVisible();
  return fact;
}

test('project memory filters facts whose saved conversation evidence is from an older version', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Language / 语言', { exact: true }).selectOption({ label: 'English' });
  await importConversation(page, 'memory-stale-evidence.json', 'The first saved version records the stable deployment target.');

  const dialog = await openProjectMemory(page);
  await saveCurrentSession(dialog, 1);
  const staleFact = await addConversationFact(dialog, 'Deployment target',
    'Keep the original deployment target.', 'The stable deployment target', 1);

  await importConversation(page, 'memory-stale-evidence.json',
    'The first saved version records the stable deployment target. The second version adds a reviewed rollback route.');
  await saveCurrentSession(dialog, 2);
  const currentFact = await addConversationFact(dialog, 'Rollback route',
    'Keep the reviewed rollback route.', 'a reviewed rollback route', 2);

  const staleEvidenceLabel = 'Evidence from an older session version';
  await expect(staleFact).toContainText(staleEvidenceLabel);
  await expect(currentFact).not.toContainText(staleEvidenceLabel);

  const browse = dialog.getByRole('region', { name: 'Browse project memory', exact: true });
  const staleFilter = browse.getByLabel('Evidence version', { exact: true });
  await staleFilter.selectOption('older');
  const facts = dialog.locator('.memory-fact-list .memory-fact');
  await expect(facts).toHaveCount(1);
  await expect(facts).toContainText('Keep the original deployment target.');
  await expect(facts).not.toContainText('Keep the reviewed rollback route.');

  await browse.getByRole('button', { name: 'View all memories', exact: true }).click();
  await expect(facts).toHaveCount(2);
  await expect(facts).toContainText('Keep the original deployment target.');
  await expect(facts).toContainText('Keep the reviewed rollback route.');
});
