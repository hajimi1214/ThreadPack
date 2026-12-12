import { test, expect } from '@playwright/test';
import type { Locator } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

async function addReviewFact(dialog: Locator, topic: string, statement: string, category = 'decision'): Promise<Locator> {
  await dialog.getByRole('button', { name: 'Add fact', exact: true }).click();
  const form = dialog.locator('.memory-form');
  await form.getByRole('combobox', { name: 'Category', exact: true }).selectOption(category);
  await form.getByRole('textbox', { name: 'Topic', exact: true }).fill(topic);
  await form.getByRole('textbox', { name: 'Fact or current state', exact: true }).fill(statement);
  await form.getByRole('combobox', { name: 'Evidence type', exact: true }).selectOption('user');
  await form.getByRole('button', { name: 'Save for review', exact: true }).click();
  await expect(form).toHaveCount(0, { timeout: 30_000 });
  const fact = dialog.locator('.memory-fact-list > .memory-fact > p').filter({ hasText: statement }).locator('..');
  await expect(fact).toBeVisible({ timeout: 30_000 });
  return fact;
}

async function rejectFact(fact: Locator): Promise<void> {
  await fact.locator('.memory-fact-actions').getByRole('button', { name: 'Reject', exact: true }).click();
  await fact.locator('.memory-fact-reject-confirmation').getByRole('button', { name: 'Confirm rejection', exact: true }).click();
}

test('conflict review clears filters, isolates projects, preserves failed operations and follows resolution in five languages', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('/');
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Local project library', exact: true });
  await expect(dialog.locator('.project-list')).toHaveAttribute('aria-busy', 'false');
  await dialog.getByRole('textbox', { name: 'Project name', exact: true }).first().fill('Conflict review project A');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();

  await addReviewFact(dialog, 'Network mode', 'Use only the internal network.');
  const replacement = await addReviewFact(dialog, 'Network mode', 'Use the public network.');
  const replacementId = await replacement.getAttribute('data-fact-id');
  expect(replacementId).toBeTruthy();
  await addReviewFact(dialog, 'Reply preference', 'Keep the ordinary review candidate separate.', 'preference');
  const historical = await addReviewFact(dialog, 'Historical risk', 'A rejected record stays in history.', 'risk');
  await rejectFact(historical);
  await expect(historical).toHaveClass(/rejected/, { timeout: 30_000 });

  const cards = dialog.locator('.memory-fact-list > .memory-fact');
  const browse = dialog.locator('.memory-browse');
  await browse.getByRole('searchbox').fill('No matching text');
  await browse.getByRole('combobox', { name: 'Memory type', exact: true }).selectOption('task');
  await browse.getByRole('combobox', { name: 'Lifecycle status', exact: true }).selectOption('rejected');
  await browse.getByRole('combobox', { name: 'Task progress', exact: true }).selectOption('blocked');
  await expect(cards).toHaveCount(0);

  await dialog.locator('.memory-conflict-banner').getByRole('button', { name: 'Review conflicts', exact: true }).click();
  const conflictFilter = browse.getByRole('checkbox', { name: 'Unresolved conflicts only', exact: true });
  await expect(conflictFilter).toBeChecked();
  await expect(conflictFilter).toBeFocused();
  await expect(browse.getByRole('searchbox')).toHaveValue('');
  for (const select of await browse.getByRole('combobox').all()) await expect(select).toHaveValue('all');
  await expect(browse.getByRole('status')).toHaveText('Showing 2 of 2 conflicting facts.');
  await expect(cards).toHaveCount(2);
  await expect(cards.filter({ hasText: 'Reply preference' })).toHaveCount(0);
  await expect(cards.filter({ hasText: 'Historical risk' })).toHaveCount(0);
  for (const comparison of await cards.locator('.memory-conflict-details').all()) {
    await expect(comparison).toHaveAttribute('open', '');
    await expect(comparison.locator('.memory-conflict-entry')).toHaveCount(1);
  }

  const locales = [
    { label: 'English', filter: 'Unresolved conflicts only', clear: 'Clear filters', count: 'Showing 2 of 2 conflicting facts.' },
    { label: '简体中文', filter: '仅显示未解决的冲突', clear: '清除筛选', count: '显示 2/2 条冲突事实。' },
    { label: '日本語', filter: '未解決の競合のみ', clear: '絞り込みを解除', count: '競合する事実 2 件中 2 件を表示。' },
    { label: 'Français', filter: 'Conflits non résolus uniquement', clear: 'Effacer les filtres', count: '2 faits en conflit affichés sur 2.' },
    { label: 'Español', filter: 'Solo conflictos sin resolver', clear: 'Borrar filtros', count: 'Se muestran 2 de 2 hechos en conflicto.' },
  ];
  for (const locale of locales) {
    await page.getByLabel('Language / 语言', { exact: true }).selectOption({ label: locale.label });
    const localizedBrowse = page.locator('.project-dialog .memory-browse');
    await expect(localizedBrowse.getByRole('checkbox', { name: locale.filter, exact: true })).toBeChecked();
    await expect(localizedBrowse.getByRole('button', { name: locale.clear, exact: true })).toBeVisible();
    await expect(localizedBrowse.getByRole('status')).toHaveText(locale.count);
  }
  await page.getByLabel('Language / 语言', { exact: true }).selectOption({ label: 'English' });
  await browse.getByRole('button', { name: 'Clear filters', exact: true }).click();
  await expect(conflictFilter).not.toBeChecked();
  await expect(cards).toHaveCount(4);
  await conflictFilter.check();

  await dialog.getByRole('textbox', { name: 'Project name', exact: true }).first().fill('Conflict review project B');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  await addReviewFact(dialog, 'Project B preference', 'Project B has an ordinary review candidate.', 'preference');
  await expect(conflictFilter).not.toBeChecked();
  await expect(cards).toHaveCount(1);
  await expect(dialog.locator('.memory-conflict-banner')).toHaveCount(0);
  await dialog.locator('.project-list-item').filter({ hasText: 'Conflict review project A' }).click();
  await expect(conflictFilter).not.toBeChecked();
  await expect(cards).toHaveCount(4, { timeout: 30_000 });
  await dialog.getByRole('button', { name: 'Review conflicts', exact: true }).click();

  // Abort the real write path once, before the rejected record can be published.
  await page.evaluate(factId => {
    const originalPut = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      if (this.name === 'memory' && value?.id === factId && value?.status === 'rejected') {
        IDBObjectStore.prototype.put = originalPut;
        throw new Error('Synthetic conflict rejection failure.');
      }
      return key === undefined ? originalPut.call(this, value) : originalPut.call(this, value, key);
    };
  }, replacementId!);
  const conflictingReplacement = dialog.locator(`.memory-fact[data-fact-id="${replacementId}"]`);
  await rejectFact(conflictingReplacement);
  await expect(dialog.locator('.project-memory .project-error')).toContainText('Synthetic conflict rejection failure.');
  await expect(cards).toHaveCount(2);
  await expect(browse.getByRole('status')).toHaveText('Showing 2 of 2 conflicting facts.');
  await expect(dialog.locator('.memory-browse-empty')).toHaveCount(0);

  await rejectFact(conflictingReplacement);
  await expect(cards).toHaveCount(0, { timeout: 30_000 });
  await expect(dialog.locator('.memory-browse-empty')).toHaveText('There are no unresolved conflicts.');
  await expect(browse.getByRole('status')).toHaveText('Showing 0 of 0 conflicting facts.');
  await expect(dialog.locator('.memory-conflict-banner')).toHaveCount(0);
  await browse.getByRole('button', { name: 'Clear filters', exact: true }).click();
  await expect(cards).toHaveCount(4);
  await expect(conflictingReplacement).toHaveClass(/rejected/);
  await expect(conflictFilter).not.toBeChecked();
});

test('editing a conflicting task from the conflict queue updates the same fact and clears the conflict', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Local project library', exact: true });
  await expect(dialog.locator('.project-list')).toHaveAttribute('aria-busy', 'false');
  await dialog.getByRole('textbox', { name: 'Project name', exact: true }).first().fill('Conflicting task edit project');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();

  const topic = 'Release bundle';
  const keptStatement = 'Verify the release bundle before handoff.';
  const changedStatement = 'Recheck the release bundle before handoff.';
  await addReviewFact(dialog, topic, keptStatement, 'task');
  const changedFact = await addReviewFact(dialog, topic, changedStatement, 'task');
  const changedFactId = await changedFact.getAttribute('data-fact-id');
  expect(changedFactId).toBeTruthy();

  const browse = dialog.locator('.memory-browse');
  const conflictFilter = browse.getByRole('checkbox', { name: 'Unresolved conflicts only', exact: true });
  await dialog.getByRole('button', { name: 'Review conflicts', exact: true }).click();
  await expect(conflictFilter).toBeChecked();
  const conflictCards = dialog.locator('.memory-fact-list > .memory-fact');
  await expect(conflictCards).toHaveCount(2);

  const taskToEdit = dialog.locator(`.memory-fact[data-fact-id="${changedFactId}"]`);
  await taskToEdit.locator('.memory-fact-actions').getByRole('button', { name: 'Update task', exact: true }).click();
  const form = dialog.locator('.memory-form');
  await expect(form.getByRole('combobox', { name: 'Category', exact: true })).toBeDisabled();
  await form.locator('textarea').nth(0).fill(keptStatement);
  await form.locator('select').nth(1).selectOption('unclear');
  await form.getByRole('button', { name: 'Save for review', exact: true }).click();
  await expect(form).toHaveCount(0, { timeout: 30_000 });

  const updatedFact = dialog.locator(`.memory-fact[data-fact-id="${changedFactId}"]`);
  await expect(updatedFact).toContainText(keptStatement);
  await expect(updatedFact).toHaveClass(/needs-review/);
  await expect(updatedFact.locator('.memory-conflict-details')).toHaveCount(0);
  await expect(dialog.locator(`.memory-fact[data-fact-id="${changedFactId}"]`)).toHaveCount(1);
  await expect(conflictFilter).not.toBeChecked();

  await conflictFilter.check();
  await expect(conflictCards).toHaveCount(0);
  await expect(dialog.locator('.memory-browse-empty')).toHaveText('There are no unresolved conflicts.');
});

test('correcting a conflicting review decision updates the same fact and clears the conflict', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Local project library', exact: true });
  await expect(dialog.locator('.project-list')).toHaveAttribute('aria-busy', 'false');
  await dialog.getByRole('textbox', { name: 'Project name', exact: true }).first().fill('Conflicting decision edit project');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();

  const topic = 'Release channel';
  const keptStatement = 'Use the stable release channel.';
  const changedStatement = 'Use the preview release channel.';
  await addReviewFact(dialog, topic, keptStatement);
  const changedFact = await addReviewFact(dialog, topic, changedStatement);
  const changedFactId = await changedFact.getAttribute('data-fact-id');
  expect(changedFactId).toBeTruthy();

  const browse = dialog.locator('.memory-browse');
  const conflictFilter = browse.getByRole('checkbox', { name: 'Unresolved conflicts only', exact: true });
  await dialog.getByRole('button', { name: 'Review conflicts', exact: true }).click();
  await expect(conflictFilter).toBeChecked();
  const conflictCards = dialog.locator('.memory-fact-list > .memory-fact');
  await expect(conflictCards).toHaveCount(2);

  const decisionToCorrect = dialog.locator(`.memory-fact[data-fact-id="${changedFactId}"]`);
  await decisionToCorrect.locator('.memory-fact-actions').getByRole('button', { name: 'Correct fact', exact: true }).click();
  const form = dialog.locator('.memory-form');
  await form.locator('textarea').nth(0).fill(keptStatement);
  await form.getByRole('button', { name: 'Save for review', exact: true }).click();
  await expect(page.locator('.toast')).toContainText('Existing fact updated for review.');
  await expect(form).toHaveCount(0, { timeout: 30_000 });

  const updatedFact = dialog.locator(`.memory-fact[data-fact-id="${changedFactId}"]`);
  await expect(updatedFact).toContainText(keptStatement);
  await expect(updatedFact).toHaveClass(/needs-review/);
  await expect(updatedFact.locator('.memory-conflict-details')).toHaveCount(0);
  await expect(dialog.locator(`.memory-fact[data-fact-id="${changedFactId}"]`)).toHaveCount(1);
  await expect(conflictFilter).not.toBeChecked();

  await conflictFilter.check();
  await expect(conflictCards).toHaveCount(0);
  await expect(dialog.locator('.memory-browse-empty')).toHaveText('There are no unresolved conflicts.');
});

test('editing a conflicting user preference updates the original fact', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Local project library', exact: true });
  await expect(dialog.locator('.project-list')).toHaveAttribute('aria-busy', 'false');
  await dialog.getByRole('textbox', { name: 'Project name', exact: true }).first().fill('Conflicting preference edit project');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();

  const topic = 'Response style';
  const keptStatement = 'Keep answers concise.';
  const changedStatement = 'Keep answers comprehensive.';
  const keptFact = await addReviewFact(dialog, topic, keptStatement, 'preference');
  const keptFactId = await keptFact.getAttribute('data-fact-id');
  expect(keptFactId).toBeTruthy();
  const changedFact = await addReviewFact(dialog, topic, changedStatement, 'preference');
  const changedFactId = await changedFact.getAttribute('data-fact-id');
  expect(changedFactId).toBeTruthy();

  const browse = dialog.locator('.memory-browse');
  const conflictFilter = browse.getByRole('checkbox', { name: 'Unresolved conflicts only', exact: true });
  await dialog.getByRole('button', { name: 'Review conflicts', exact: true }).click();
  await expect(conflictFilter).toBeChecked();
  const conflictCards = dialog.locator('.memory-fact-list > .memory-fact');
  await expect(conflictCards).toHaveCount(2);

  const keptPreference = dialog.locator(`.memory-fact[data-fact-id="${keptFactId}"]`);
  await keptPreference.locator('.memory-conflict-entry').filter({ hasText: changedStatement })
    .getByRole('button', { name: 'Correct fact', exact: true }).click();
  const form = dialog.locator('.memory-form');
  await expect(form.locator('textarea').nth(0)).toHaveValue(changedStatement);
  await expect(form.getByRole('combobox', { name: 'Category', exact: true })).toBeDisabled();
  await form.locator('textarea').nth(0).fill(keptStatement);
  await form.getByRole('button', { name: 'Save for review', exact: true }).click();
  await expect(form).toHaveCount(0, { timeout: 30_000 });

  const updatedFact = dialog.locator(`.memory-fact[data-fact-id="${changedFactId}"]`);
  await expect(updatedFact).toContainText(keptStatement);
  await expect(updatedFact).toHaveClass(/needs-review/);
  await expect(updatedFact.locator('.memory-conflict-details')).toHaveCount(0);
  await expect(dialog.locator(`.memory-fact[data-fact-id="${changedFactId}"]`)).toHaveCount(1);
  await expect(dialog.locator(`.memory-fact[data-fact-id="${keptFactId}"]`)).toContainText(keptStatement);
  await expect(conflictFilter).not.toBeChecked();
  await conflictFilter.check();
  await expect(conflictCards).toHaveCount(0);
});
