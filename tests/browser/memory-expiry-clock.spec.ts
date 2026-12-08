import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import type { ProjectMemoryFact } from '../../src/projects/memory-types';
import { setupLocalProjectTrust } from './helpers/project-trust';

test.use({ locale: 'en-US', serviceWorkers: 'block' });

const fixtureTime = Date.UTC(2026, 0, 2, 12);
const sourceProjectId = 'synthetic-memory-expiry-clock';
const projectName = 'Memory expiry clock project';
const firstDeadline = fixtureTime + 10 * 60_000;
const secondDeadline = fixtureTime + 20 * 60_000;

function backup(): string {
  const facts: ProjectMemoryFact[] = [
    ['timer-expiry', 'Timer expiry fact', 'TIMER_CURRENT_STATEMENT', 'confirmed', firstDeadline],
    ['focus-expiry', 'Focus expiry fact', 'FOCUS_CURRENT_STATEMENT', 'confirmed', secondDeadline],
    ['terminal-rejected', 'Rejected history fact', 'REJECTED_HISTORY_STATEMENT', 'rejected', fixtureTime + 60_000],
  ].map(([id, topic, statement, status, expiresAt]) => ({
    key: `${sourceProjectId}\0${id}`, id: id as string, projectId: sourceProjectId,
    category: 'decision', topic: topic as string, normalizedTopic: (topic as string).toLowerCase(),
    statement: statement as string, origin: 'user', status: status as ProjectMemoryFact['status'],
    statusHistory: [{ status: status as ProjectMemoryFact['status'], changedAt: fixtureTime }],
    expiresAt: expiresAt as number,
    evidence: [{ id: `evidence-${id}`, kind: 'user', reference: 'Synthetic imported note', quote: '',
      recordedAt: fixtureTime, verification: 'unattached' }],
    conflictsWith: [], createdAt: fixtureTime, updatedAt: fixtureTime,
  }));
  return [{
    type: 'threadpack_project', version: 8, projectId: sourceProjectId, createdAt: fixtureTime,
    project: { name: projectName, summary: 'Synthetic expiry projection fixture.', importantNotes: '',
      createdAt: fixtureTime, updatedAt: fixtureTime },
    sessionCount: 0, revisionCount: 0, factCount: facts.length, updateCount: 0, claimCount: 0,
    trustStateCount: 0, trustEventCount: 0,
  }, ...facts.map(data => ({ type: 'memory', data,
    fingerprint: createHash('sha256').update(JSON.stringify(data)).digest('hex') }))]
    .map(record => JSON.stringify(record)).join('\n') + '\n';
}

async function storedState(page: Page): Promise<Record<string, unknown[]>> {
  return page.evaluate(async () => {
    const request = indexedDB.open('threadpack-project-library');
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const names = [...database.objectStoreNames];
      const transaction = database.transaction(names, 'readonly');
      const done = new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onabort = () => reject(transaction.error);
        transaction.onerror = () => reject(transaction.error);
      });
      const entries = await Promise.all(names.map(async name => {
        const operation = transaction.objectStore(name).getAll();
        const rows = await new Promise<unknown[]>((resolve, reject) => {
          operation.onsuccess = () => resolve(operation.result);
          operation.onerror = () => reject(operation.error);
        });
        return [name, rows] as const;
      }));
      await done;
      return Object.fromEntries(entries);
    } finally { database.close(); }
  });
}

test('memory expiry clock updates only projections, invalidates old context and preserves drafts and stored trust', async ({ page }) => {
  test.setTimeout(60_000);
  await page.clock.install({ time: new Date(fixtureTime) });
  await page.goto('/');
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Local project library', exact: true });
  await expect(dialog.locator('.project-list')).toHaveAttribute('aria-busy', 'false');
  const chooser = page.waitForEvent('filechooser');
  await dialog.locator('.project-library-heading').getByRole('button', { name: 'Restore backup', exact: true }).click();
  await (await chooser).setFiles({ name: 'synthetic-memory-expiry-clock.jsonl', mimeType: 'application/x-ndjson',
    buffer: Buffer.from(backup()) });
  const restore = dialog.getByRole('region', { name: 'Review backup before restoring', exact: true })
    .getByRole('button', { name: 'Restore as a separate project', exact: true });
  await expect(restore).toBeEnabled();
  await restore.click();
  await expect(dialog.locator('.project-detail-heading h3')).toHaveText(projectName);
  const projectId = await dialog.locator('.project-list-item[aria-pressed="true"]').getAttribute('data-project-id');
  expect(projectId).toBeTruthy();
  await setupLocalProjectTrust(page, dialog);

  const timerFact = dialog.locator('.memory-fact[data-fact-id="timer-expiry"]');
  const focusFact = dialog.locator('.memory-fact[data-fact-id="focus-expiry"]');
  const rejectedFact = dialog.locator('.memory-fact[data-fact-id="terminal-rejected"]');
  await expect(timerFact).toHaveClass(/confirmed/);
  await expect(focusFact).toHaveClass(/confirmed/);
  await expect(rejectedFact).toHaveClass(/rejected/);
  const timeline = dialog.locator('.memory-timeline');
  await timeline.locator(':scope > summary').click();
  await expect(timeline.locator('.memory-timeline-count')).toHaveText('3 status events');

  await dialog.getByRole('combobox', { name: 'Lifecycle', exact: true }).selectOption('active');
  await dialog.getByRole('button', { name: 'Build context', exact: true }).click();
  const output = dialog.locator('.memory-context-output');
  await expect(output).toHaveValue(/TIMER_CURRENT_STATEMENT/);
  await expect(output).toHaveValue(/FOCUS_CURRENT_STATEMENT/);
  const originalOutput = await output.inputValue();
  const before = await storedState(page);
  expect(before.projectTrust).toHaveLength(1);
  const originalFacts = before.memory as ProjectMemoryFact[];
  expect(originalFacts.find(fact => fact.id === 'timer-expiry')?.expiresAt).toBe(firstDeadline);
  expect(originalFacts.find(fact => fact.id === 'timer-expiry')?.status).toBe('confirmed');

  // An ordinary focus notification without a state change keeps valid output.
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(output).toHaveValue(originalOutput);
  await dialog.getByRole('button', { name: 'Add fact', exact: true }).click();
  const form = dialog.locator('.memory-form');
  const draftTopic = form.getByRole('textbox', { name: 'Topic', exact: true });
  const draftStatement = form.getByRole('textbox', { name: 'Fact or current state', exact: true });
  await draftTopic.fill('UNSAVED_DRAFT_TOPIC');
  await draftStatement.fill('UNSAVED_DRAFT_STATEMENT');
  await draftTopic.focus();
  await expect(draftTopic).toBeFocused();
  expect(await page.evaluate(() => Date.now())).toBeLessThan(firstDeadline);

  // Advance the installed browser timer across the actual saved deadline while
  // leaving the panel open. There is no reload, locale switch or store read.
  await page.clock.fastForward(firstDeadline - await page.evaluate(() => Date.now()) + 100);
  await expect(timerFact).toHaveClass(/expired/, { timeout: 5000 });
  await expect(focusFact).toHaveClass(/confirmed/);
  await expect(rejectedFact).toHaveClass(/rejected/);
  await expect(output).toHaveCount(0);
  await expect(draftTopic).toHaveValue('UNSAVED_DRAFT_TOPIC');
  await expect(draftStatement).toHaveValue('UNSAVED_DRAFT_STATEMENT');
  await expect(draftTopic).toBeFocused();
  await expect(timeline.locator('[data-timeline-fact-id="timer-expiry"][data-history-index="1"]'))
    .toContainText('Projected from the expiration date');
  expect(await storedState(page)).toEqual(before);

  await dialog.getByRole('button', { name: 'Build context', exact: true }).click();
  await expect(output).toHaveValue(/FOCUS_CURRENT_STATEMENT/);
  await expect(output).not.toHaveValue(/TIMER_CURRENT_STATEMENT/);
  const afterTimerOutput = await output.inputValue();
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(output).toHaveValue(afterTimerOutput);

  // A wall-clock jump does not itself fire scheduled timers. A hidden page
  // must remain unchanged until visibility is restored.
  await draftTopic.focus();
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.clock.setSystemTime(new Date(secondDeadline + 100));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(focusFact).toHaveClass(/confirmed/);
  await expect(output).toHaveValue(afterTimerOutput);
  await expect(draftTopic).toHaveValue('UNSAVED_DRAFT_TOPIC');
  await expect(draftStatement).toHaveValue('UNSAVED_DRAFT_STATEMENT');
  await expect(draftTopic).toBeFocused();
  expect(await storedState(page)).toEqual(before);

  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(focusFact).toHaveClass(/expired/);
  await expect(output).toHaveCount(0);
  await expect(draftTopic).toHaveValue('UNSAVED_DRAFT_TOPIC');
  await expect(draftStatement).toHaveValue('UNSAVED_DRAFT_STATEMENT');
  await expect(draftTopic).toBeFocused();
  await expect(timeline.locator('.memory-timeline-count')).toHaveText('5 status events');
  await expect(timeline.locator('[data-timeline-fact-id="focus-expiry"][data-history-index="1"]'))
    .toContainText('Projected from the expiration date');
  expect(await storedState(page)).toEqual(before);
  await dialog.getByRole('button', { name: 'Build context', exact: true }).click();
  await expect(output).not.toHaveValue(/TIMER_CURRENT_STATEMENT|FOCUS_CURRENT_STATEMENT/);
  expect(await storedState(page)).toEqual(before);
});
