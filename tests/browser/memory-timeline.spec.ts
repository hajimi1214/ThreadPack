import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import type { MemoryStatusChange, ProjectMemoryFact } from '../../src/projects/memory-types';
import { setupLocalProjectTrust } from './helpers/project-trust';

test.use({ serviceWorkers: 'block' });

const fixtureTime = Date.UTC(2026, 0, 2, 12);
const sourceProjectId = 'synthetic-memory-timeline';
const projectName = 'Memory timeline project A';

function fixtureFact(id: string, changedAt: number, history?: MemoryStatusChange[]): ProjectMemoryFact {
  const status = history?.at(-1)?.status ?? 'needs-review';
  const topic = `Timeline ${id}`;
  return {
    key: `${sourceProjectId}\0${id}`, id, projectId: sourceProjectId,
    category: 'decision', topic, normalizedTopic: topic.toLowerCase(),
    statement: `Synthetic statement for ${id}.`, origin: 'user', status,
    ...(history ? { statusHistory: history } : {}),
    evidence: [{ id: `evidence-${id}`, kind: 'user', reference: 'Synthetic imported note', quote: '',
      recordedAt: fixtureTime, verification: 'unattached' }],
    conflictsWith: [], createdAt: fixtureTime, updatedAt: changedAt,
  };
}

function timelineBackup(): string {
  const facts = Array.from({ length: 49 }, (_, index) => fixtureFact(`ordinary-${String(index).padStart(2, '0')}`,
    fixtureTime + index * 1000, [{ status: 'needs-review', changedAt: fixtureTime + index * 1000 }]));
  facts.push(
    fixtureFact('imported-confirmed', fixtureTime + 52_000, [
      { status: 'needs-review', changedAt: fixtureTime + 51_000 },
      { status: 'confirmed', changedAt: fixtureTime + 52_000 },
    ]),
    fixtureFact('terminal-rejected', fixtureTime + 54_000, [
      { status: 'needs-review', changedAt: fixtureTime + 53_000 },
      { status: 'rejected', changedAt: fixtureTime + 54_000 },
    ]),
    fixtureFact('tie-a', fixtureTime + 50_000, [
      { status: 'proposed', changedAt: fixtureTime + 50_000 },
      { status: 'needs-review', changedAt: fixtureTime + 50_000,
        trustEventId: 'untrusted-imported-event', trustEventHash: 'a'.repeat(64), trustKeyId: 'untrusted-imported-key' },
    ]),
    fixtureFact('tie-b', fixtureTime + 50_000, [{ status: 'needs-review', changedAt: fixtureTime + 50_000 }]),
    fixtureFact('invalid-time', Number.MAX_SAFE_INTEGER, [{ status: 'needs-review', changedAt: Number.MAX_SAFE_INTEGER }]),
    { ...fixtureFact('fallback-initial', fixtureTime + 55_000), createdAt: fixtureTime + 55_000 },
    { ...fixtureFact('projected-expiry', fixtureTime + 56_000,
      [{ status: 'needs-review', changedAt: fixtureTime + 56_000 }]), expiresAt: fixtureTime + 57_000 },
  );
  const records: unknown[] = [{
    type: 'threadpack_project', version: 8, projectId: sourceProjectId, createdAt: fixtureTime,
    project: { name: projectName, summary: 'Synthetic project memory timeline fixtures.', importantNotes: '',
      createdAt: fixtureTime, updatedAt: fixtureTime + 56_000 },
    sessionCount: 0, revisionCount: 0, factCount: facts.length, updateCount: 0, claimCount: 0,
    trustStateCount: 0, trustEventCount: 0,
  }];
  records.push(...facts.map(data => ({ type: 'memory',
    fingerprint: createHash('sha256').update(JSON.stringify(data)).digest('hex'), data })));
  return records.map(record => JSON.stringify(record)).join('\n') + '\n';
}

async function readStoredFacts(page: Page, projectId: string): Promise<string> {
  return page.evaluate(async id => {
    const request = indexedDB.open('threadpack-project-library');
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const transaction = database.transaction(['memory'], 'readonly');
      const completed = new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error);
      });
      // Read the object store directly so the projection-only index fixture below
      // cannot alter the persisted-record comparison.
      const operation = transaction.objectStore('memory').getAll();
      const facts = await new Promise<ProjectMemoryFact[]>((resolve, reject) => {
        operation.onsuccess = () => resolve(operation.result);
        operation.onerror = () => reject(operation.error);
      });
      await completed;
      return JSON.stringify(facts.filter(fact => fact.projectId === id).sort((first, second) => first.id.localeCompare(second.id)));
    } finally { database.close(); }
  }, projectId);
}

test('project memory timeline orders and pages events, preserves trust boundaries and locates facts across filters', async ({ page }) => {
  test.setTimeout(180_000);
  await page.clock.setFixedTime(fixtureTime + 56_500);
  await page.goto('/');
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Local project library', exact: true })).toBeVisible();
  const dialog = page.locator('.project-dialog');
  await expect(dialog.locator('.project-list')).toHaveAttribute('aria-busy', 'false');

  const chooser = page.waitForEvent('filechooser');
  await dialog.locator('.project-library-heading').getByRole('button', { name: 'Restore backup', exact: true }).click();
  await (await chooser).setFiles({ name: 'synthetic-memory-timeline.jsonl', mimeType: 'application/x-ndjson',
    buffer: Buffer.from(timelineBackup()) });
  const restore = dialog.getByRole('region', { name: 'Review backup before restoring', exact: true })
    .getByRole('button', { name: 'Restore as a separate project', exact: true });
  await expect(restore).toBeEnabled({ timeout: 30_000 });
  await restore.click();
  const imported = dialog.locator('.project-list-item').filter({ hasText: projectName });
  await expect(imported).toBeVisible({ timeout: 30_000 });
  const projectId = await imported.getAttribute('data-project-id');
  expect(projectId).toBeTruthy();
  const timeline = dialog.locator('.memory-timeline');
  await expect(timeline.locator('.memory-timeline-count')).toHaveText('59 status events', { timeout: 30_000 });
  // Simulate a due date observed by the projection after the store's expiration
  // scan. This changes a returned read-only fixture snapshot, never IndexedDB.
  await page.evaluate(projectedExpiry => {
    const originalGetAll = IDBIndex.prototype.getAll;
    (window as Window & { __restoreTimelineRead?: () => void }).__restoreTimelineRead = () => {
      IDBIndex.prototype.getAll = originalGetAll;
    };
    IDBIndex.prototype.getAll = function (...args: Parameters<IDBIndex['getAll']>) {
      const operation = originalGetAll.apply(this, args);
      if (this.objectStore.name === 'memory' && this.objectStore.transaction.mode === 'readonly') {
        operation.addEventListener('success', () => {
          const fact = (operation.result as ProjectMemoryFact[]).find(candidate => candidate.id === 'projected-expiry');
          if (fact) fact.expiresAt = projectedExpiry;
        });
      }
      return operation;
    };
  }, fixtureTime + 56_250);
  await page.getByLabel('Language / 语言', { exact: true }).selectOption({ label: '简体中文' });
  await expect(timeline.locator('.memory-timeline-count')).toHaveText('60 条状态事件', { timeout: 30_000 });
  await page.getByLabel('Language / 语言', { exact: true }).selectOption({ label: 'English' });
  await expect(timeline.locator('.memory-timeline-count')).toHaveText('60 status events', { timeout: 30_000 });
  await expect(timeline).not.toHaveAttribute('open', '');
  const storedBefore = await readStoredFacts(page, projectId!);
  await timeline.locator('summary').focus();
  await timeline.locator('summary').press('Enter');
  await expect(timeline).toHaveAttribute('open', '');
  await expect(timeline).toContainText('Titles and categories reflect the current facts');
  const events = timeline.locator('ol > li');
  await expect(events).toHaveCount(50);
  await expect(events.first()).toHaveAttribute('data-timeline-fact-id', 'projected-expiry');
  await expect(events.first()).toContainText('Projected from the expiration date');
  await expect(events.first()).toContainText('Status event is not authenticated on this device');
  await expect(events.nth(2)).toHaveAttribute('data-timeline-fact-id', 'fallback-initial');
  await expect(events.nth(3)).toHaveAttribute('data-timeline-fact-id', 'terminal-rejected');
  await expect(events.nth(3).locator('.memory-status')).toHaveText('Rejected');
  // Assert each imported event independently, including a confirmed status with no signature.
  await expect(timeline.locator('[data-timeline-fact-id="imported-confirmed"]')).toHaveCount(2);
  for (const event of await timeline.locator('[data-timeline-fact-id="imported-confirmed"]').all()) {
    await expect(event).toContainText('Status event is not authenticated on this device');
    await expect(event).not.toContainText('Status event authenticated by this local project key');
  }
  await expect(timeline.locator('[data-timeline-fact-id="tie-a"][data-history-index="1"]'))
    .toContainText('Status event is not authenticated on this device');
  expect(await events.nth(7).getAttribute('data-timeline-fact-id')).toBe('tie-a');
  expect(await events.nth(7).getAttribute('data-history-index')).toBe('0');
  expect(await events.nth(8).getAttribute('data-timeline-fact-id')).toBe('tie-a');
  expect(await events.nth(8).getAttribute('data-history-index')).toBe('1');
  expect(await events.nth(9).getAttribute('data-timeline-fact-id')).toBe('tie-b');
  const firstTimes = await events.locator('time').evaluateAll(elements => elements.map(element => element.getAttribute('datetime')));
  await timeline.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(events).toHaveCount(10);
  await expect(timeline.locator('.memory-timeline-pagination')).toContainText('Page 2 of 2');
  await expect(events.last()).toHaveAttribute('data-timeline-fact-id', 'invalid-time');
  await expect(events.last().locator('time')).toHaveText('Date unavailable');
  await expect(events.last().locator('time')).not.toHaveAttribute('datetime');
  const secondTimes = await events.locator('time').evaluateAll(elements => elements.map(element => element.getAttribute('datetime')));
  const validTimes = [...firstTimes, ...secondTimes].filter((value): value is string => value !== null).map(value => Date.parse(value));
  expect(validTimes.every((value, index) => index === 0 || value <= validTimes[index - 1]!)).toBe(true);

  const browse = dialog.locator('.memory-browse');
  await browse.getByRole('checkbox', { name: 'Unresolved conflicts only', exact: true }).check();
  await browse.getByRole('searchbox').fill('No visible memory');
  await browse.getByRole('combobox', { name: 'Memory type', exact: true }).selectOption('task');
  await browse.getByRole('combobox', { name: 'Lifecycle status', exact: true }).selectOption('rejected');
  await browse.getByRole('combobox', { name: 'Task progress', exact: true }).selectOption('blocked');
  await expect(dialog.locator('.memory-fact-list > .memory-fact')).toHaveCount(0);
  await expect(browse.getByRole('button', { name: 'View all memories', exact: true })).toBeVisible();
  await browse.getByRole('button', { name: 'View all memories', exact: true }).click();
  await expect(browse.getByRole('searchbox')).toHaveValue('');
  await expect(browse.getByRole('checkbox', { name: 'Unresolved conflicts only', exact: true })).not.toBeChecked();
  for (const select of await browse.getByRole('combobox').all()) await expect(select).toHaveValue('all');
  await timeline.locator('[data-timeline-fact-id="ordinary-00"]').getByRole('button', { name: 'View fact', exact: true }).click();
  const targetCard = dialog.locator('.memory-fact[data-fact-id="ordinary-00"]');
  await expect(targetCard).toBeFocused();
  await expect(targetCard).toBeInViewport();
  await expect(browse.getByRole('searchbox')).toHaveValue('');
  await expect(browse.getByRole('checkbox')).not.toBeChecked();
  for (const select of await browse.getByRole('combobox').all()) await expect(select).toHaveValue('all');
  expect(await readStoredFacts(page, projectId!)).toBe(storedBefore);

  const localeTitles = [
    ['简体中文', '项目记忆时间线', '查看事实'],
    ['日本語', 'プロジェクト記憶のタイムライン', '事実を表示'],
    ['Français', 'Chronologie de la mémoire du projet', 'Voir le fait'],
    ['Español', 'Cronología de la memoria del proyecto', 'Ver hecho'],
    ['English', 'Project memory timeline', 'View fact'],
  ];
  for (const [label, title, viewFact] of localeTitles) {
    await page.getByLabel('Language / 语言', { exact: true }).selectOption({ label });
    await expect(timeline.locator('summary')).toHaveText(title!);
    await expect(timeline.getByRole('button', { name: viewFact!, exact: true }).first()).toBeVisible();
  }
  await page.setViewportSize({ width: 390, height: 844 });
  const overflowing = await timeline.locator('li, .memory-timeline-event, .memory-timeline-pagination').evaluateAll(elements =>
    elements.filter(element => element.scrollWidth > element.clientWidth + 1).map(element => element.className));
  expect(overflowing).toEqual([]);
  await page.setViewportSize({ width: 1440, height: 1000 });

  await page.evaluate(() => (window as Window & { __restoreTimelineRead?: () => void }).__restoreTimelineRead?.());
  await setupLocalProjectTrust(page, dialog);
  await targetCard.locator('.memory-fact-actions').getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(targetCard).toHaveClass(/confirmed/, { timeout: 30_000 });
  await timeline.getByRole('button', { name: 'Previous', exact: true }).click();
  await expect(events.first()).toHaveAttribute('data-timeline-fact-id', 'ordinary-00');
  await expect(events.first()).toContainText('Status event authenticated by this local project key');
  await expect(timeline.locator('[data-timeline-fact-id="imported-confirmed"]').first())
    .toContainText('Status event is not authenticated on this device');

  await timeline.getByRole('button', { name: 'Next', exact: true }).click();
  await dialog.getByRole('textbox', { name: 'Project name', exact: true }).first().fill('Memory timeline project B');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  await expect(timeline).not.toHaveAttribute('open', '');
  await timeline.locator('summary').click();
  await expect(timeline).toContainText('No memory status events yet.');
  await expect(timeline.locator('ol > li')).toHaveCount(0);
  await imported.click();
  await expect(timeline).not.toHaveAttribute('open', '');
  await timeline.locator('summary').click();
  await expect(timeline.locator('.memory-timeline-pagination')).toContainText('Page 1 of 2');
  await expect(events.first()).toHaveAttribute('data-timeline-fact-id', 'ordinary-00');
});
