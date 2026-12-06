import { test, expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import {
  bindNewConversationEvidence, prepareEvidenceRevision,
} from '../../src/projects/evidence-binding';
import type { IndexedEvidenceRevision } from '../../src/projects/evidence-binding';
import type { MemoryEvidence, ProjectMemoryFact, TaskState } from '../../src/projects/memory-types';
import { dictionary, SUPPORTED_LANGUAGES } from '../../src/i18n';
import { setupLocalProjectTrust } from './helpers/project-trust';

test.use({ serviceWorkers: 'block' });

const sourceProjectId = 'synthetic-evidence-editing-project';
const fixtureTime = 1_780_000_000_000;
const historicalQuote = 'the second-message historical evidence';
const lastPageQuote = 'the one-hundred-and-third message evidence';
const projectName = 'Evidence editing fixtures';

type JsonRecord = Record<string, unknown>;

interface ConversationFixture {
  id: string;
  title: string;
  session: JsonRecord;
  revisions: IndexedEvidenceRevision[];
  records: JsonRecord[];
}

interface StoredSnapshot {
  project: JsonRecord | null;
  facts: ProjectMemoryFact[];
  updates: JsonRecord[];
  trustState: JsonRecord | null;
  trustEvents: JsonRecord[];
  trustSequence: number;
  trustHead: string | null;
  eventIds: string[];
}

function fingerprint(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

async function conversationFixture(
  id: string, title: string, versions: string[][], updatedAt: number,
): Promise<ConversationFixture> {
  const revisions: IndexedEvidenceRevision[] = [];
  const revisionRecords: JsonRecord[] = [];
  for (const [index, messages] of versions.entries()) {
    const version = index + 1;
    const content = messages.map((message, messageIndex) => JSON.stringify({
      id: `message-${messageIndex + 1}`, role: 'user', content: message,
    })).join('\n') + '\n';
    const revision = await prepareEvidenceRevision({
      projectId: sourceProjectId, sessionId: id, version, content,
      fingerprint: fingerprint(content),
      sourceIdentity: { platform: 'generic', sourceName: `${id}.jsonl`, sourceId: id },
    });
    revisions.push(revision);
    revisionRecords.push({ type: 'revision', data: {
      sessionId: id, version, fingerprint: revision.fingerprint, content, title,
      platform: 'generic', sourceId: id, sourceName: `${id}.jsonl`,
      format: 'Messages JSON export', messageCount: messages.length, createdAt: fixtureTime + version,
    } });
  }
  const current = revisions.at(-1)!;
  const session = {
    id, sessionKey: `source:generic:${id}`, title, sourceName: `${id}.jsonl`, platform: 'generic',
    sourceId: id, format: 'Messages JSON export', messageCount: current.messages.size,
    fingerprint: current.fingerprint, currentVersion: current.version, createdAt: fixtureTime, updatedAt,
  };
  return { id, title, session, revisions, records: [{ type: 'session', data: session }, ...revisionRecords] };
}

async function conversations(large = false): Promise<ConversationFixture[]> {
  const oldMessages = Array.from({ length: large ? 105 : 3 }, (_, index) =>
    `Historical message ${index + 1} contains its own unique synthetic evidence.`);
  oldMessages[1] = `A UTF-8 prefix 文档 precedes ${historicalQuote}, followed by an unrelated suffix.`;
  if (large) oldMessages[102] = `A long conversation contains ${lastPageQuote}, inside an exact excerpt.`;
  const newMessages = oldMessages.map((message, index) =>
    index === 1 || index === 102 ? `Current revision ${index + 1} deliberately changes the historical claim.` : message);
  return [
    await conversationFixture('default-a', 'Default conversation A', [[
      'Default A first message must never replace a selected citation.',
      'Default A second message is valid evidence for its own task.',
    ]], fixtureTime + 30),
    await conversationFixture('history-b', 'Historical conversation B', [oldMessages, newMessages], fixtureTime + 20),
  ];
}

async function conversationEvidence(
  source: ConversationFixture, version = 1, messageNumber = 2,
  quote = historicalQuote, id = 'conversation-evidence',
): Promise<MemoryEvidence> {
  return bindNewConversationEvidence({
    id, kind: 'conversation', reference: `${source.title} · v${version} · message-${messageNumber}`,
    quote, projectId: sourceProjectId, sourceProjectId, sessionId: source.id,
    version, messageId: `message-${messageNumber}`, recordedAt: fixtureTime,
    verification: 'source-matched',
  }, source.revisions[version - 1]!);
}

function recordedEvidence(kind: 'repository' | 'test' | 'user', id: string): MemoryEvidence {
  if (kind === 'user') return {
    id, kind, reference: 'No source attached', quote: '', recordedAt: fixtureTime,
    verification: 'unattached', bindingStatus: 'unverified', relation: 'unverified', relationBasis: 'none',
  };
  return {
    id, kind, reference: kind === 'repository' ? `src/synthetic-${id}.ts:17` : `test-output/${id}.txt`,
    quote: kind === 'repository' ? `export const ${id.replaceAll('-', '_')} = 'observed';` : `${id} passed 7 synthetic assertions`,
    commit: '1234567890abcdef1234567890abcdef12345678',
    ...(kind === 'test' ? { command: `npm test -- --test-name-pattern=${id}` } : {}),
    recordedAt: fixtureTime, verification: 'user-recorded', bindingStatus: 'unverified',
    relation: 'unverified', relationBasis: 'none',
  };
}

function taskFixture(id: string, evidence: MemoryEvidence[], rejected = false): ProjectMemoryFact {
  return {
    key: `${sourceProjectId}\0${id}`, projectId: sourceProjectId, id,
    category: 'task', topic: `Task ${id}`, normalizedTopic: `task ${id}`,
    statement: `Complete the synthetic ${id} work item.`, origin: 'user',
    status: rejected ? 'rejected' : 'needs-review', taskState: 'in-progress',
    revision: rejected ? 2 : 1,
    statusHistory: rejected
      ? [{ status: 'needs-review', changedAt: fixtureTime }, { status: 'rejected', changedAt: fixtureTime + 1 }]
      : [{ status: 'needs-review', changedAt: fixtureTime }],
    evidence, conflictsWith: [], createdAt: fixtureTime, updatedAt: fixtureTime + (rejected ? 1 : 0),
  };
}

function backupFixture(sources: ConversationFixture[], facts: ProjectMemoryFact[]): string {
  const records: JsonRecord[] = [{
    type: 'threadpack_project', version: 8, projectId: sourceProjectId, createdAt: fixtureTime,
    project: { name: projectName, summary: 'Synthetic browser evidence editing fixtures.', importantNotes: '',
      createdAt: fixtureTime, updatedAt: fixtureTime + 30 },
    sessionCount: sources.length, revisionCount: sources.reduce((sum, source) => sum + source.revisions.length, 0),
    factCount: facts.length, updateCount: 0, claimCount: 0, trustStateCount: 0, trustEventCount: 0,
  }];
  records.push(...sources.flatMap(source => source.records));
  records.push(...facts.map(data => ({ type: 'memory', fingerprint: fingerprint(JSON.stringify(data)), data })));
  return records.map(record => JSON.stringify(record)).join('\n') + '\n';
}

async function restoreFixture(page: Page, contents: string): Promise<{ dialog: Locator; projectId: string }> {
  await page.goto('/');
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Local project library', exact: true });
  await expect(dialog.locator('.project-list')).toHaveAttribute('aria-busy', 'false');
  const chooser = page.waitForEvent('filechooser');
  await dialog.locator('.project-library-heading').getByRole('button', { name: 'Restore backup', exact: true }).click();
  await (await chooser).setFiles({
    name: 'synthetic-evidence-editing.jsonl', mimeType: 'application/x-ndjson', buffer: Buffer.from(contents),
  });
  const review = dialog.getByRole('region', { name: 'Review backup before restoring', exact: true });
  const restore = review.getByRole('button', { name: 'Restore as a separate project', exact: true });
  await expect(restore).toBeEnabled({ timeout: 30_000 });
  await restore.click();
  const imported = dialog.locator('.project-list-item').filter({ hasText: projectName });
  await expect(imported).toBeVisible({ timeout: 30_000 });
  await imported.click();
  const projectId = await imported.getAttribute('data-project-id');
  expect(projectId).toBeTruthy();
  await expect(dialog.getByRole('button', { name: 'Add fact', exact: true })).toBeEnabled({ timeout: 30_000 });
  return { dialog, projectId: projectId! };
}

async function readSnapshot(page: Page, projectId: string): Promise<StoredSnapshot> {
  return page.evaluate(async id => {
    const request = indexedDB.open('threadpack-project-library');
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const transaction = database.transaction(['projects', 'memory', 'updates', 'projectTrust', 'trustEvents'], 'readonly');
      const completed = new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onabort = () => reject(transaction.error);
        transaction.onerror = () => reject(transaction.error);
      });
      const read = <T>(operation: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
        operation.onsuccess = () => resolve(operation.result);
        operation.onerror = () => reject(operation.error);
      });
      const [project, facts, updates, trust, events] = await Promise.all([
        read(transaction.objectStore('projects').get(id)),
        read(transaction.objectStore('memory').index('projectId').getAll(IDBKeyRange.only(id))),
        read(transaction.objectStore('updates').index('projectId').getAll(IDBKeyRange.only(id))),
        read(transaction.objectStore('projectTrust').get(id)),
        read(transaction.objectStore('trustEvents').index('projectId').getAll(IDBKeyRange.only(id))),
      ]);
      await completed;
      return { project: project ?? null, facts: facts as ProjectMemoryFact[], updates,
        trustState: trust ?? null, trustEvents: events, trustSequence: trust?.sequence ?? 0,
        trustHead: trust?.headHash ?? null, eventIds: events.map(record => String(record.event.id)) };
    } finally { database.close(); }
  }, projectId);
}

function factCard(dialog: Locator, factId: string): Locator {
  return dialog.locator(`.memory-fact[data-fact-id="${factId}"]`);
}

async function openTaskEditor(dialog: Locator, factId: string): Promise<Locator> {
  await factCard(dialog, factId).getByRole('button', { name: 'Update task', exact: true }).click();
  const form = dialog.locator('.memory-form');
  await expect(form.getByRole('textbox', { name: 'Topic', exact: true })).toHaveValue(`Task ${factId}`, { timeout: 30_000 });
  await expect(form.getByRole('textbox', { name: 'Fact or current state', exact: true }))
    .toHaveValue(`Complete the synthetic ${factId} work item.`, { timeout: 30_000 });
  return form;
}

async function changeProgress(form: Locator, state: TaskState): Promise<void> {
  const progress = form.getByRole('combobox', { name: 'Task progress', exact: true });
  await progress.selectOption(state);
  await expect(progress).toHaveValue(state);
}

async function saveEditedFact(
  page: Page, dialog: Locator, projectId: string, sourceId: string, confirmed = false,
): Promise<ProjectMemoryFact> {
  const form = dialog.locator('.memory-form');
  await expect(form.getByRole('textbox', { name: 'Topic', exact: true })).toHaveValue(`Task ${sourceId}`);
  await form.getByRole('button', { name: confirmed ? 'Confirm and save' : 'Save for review', exact: true }).click();
  await expect(form).toHaveCount(0, { timeout: 30_000 });
  await expect.poll(async () => (await readSnapshot(page, projectId)).facts
    .filter(fact => fact.id !== sourceId && fact.topic === `Task ${sourceId}`).length, { timeout: 30_000 }).toBe(1);
  const edited = (await readSnapshot(page, projectId)).facts
    .find(fact => fact.id !== sourceId && fact.topic === `Task ${sourceId}`)!;
  await expect(factCard(dialog, edited.id)).toHaveClass(new RegExp(`\\b${confirmed ? 'confirmed' : 'needs-review'}\\b`), { timeout: 30_000 });
  await expect(dialog.getByRole('button', { name: 'Add fact', exact: true })).toBeEnabled({ timeout: 30_000 });
  return edited;
}

function sourceBinding(evidence: MemoryEvidence): JsonRecord {
  return {
    kind: evidence.kind, reference: evidence.reference, quote: evidence.quote,
    sessionId: evidence.sessionId, version: evidence.version, messageId: evidence.messageId,
    messageFingerprint: evidence.messageFingerprint, messageFingerprintVersion: evidence.messageFingerprintVersion,
    projectId: evidence.projectId, sourceProjectId: evidence.sourceProjectId,
    revisionFingerprint: evidence.revisionFingerprint, sourceIdentity: evidence.sourceIdentity,
    quoteFingerprint: evidence.quoteFingerprint, quoteByteRange: evidence.quoteByteRange,
    commit: evidence.commit, command: evidence.command, verification: evidence.verification,
    bindingStatus: evidence.bindingStatus, bindingIssue: evidence.bindingIssue,
  };
}

function expectRetainedSources(source: ProjectMemoryFact, edited: ProjectMemoryFact): void {
  expect(edited.evidence.map(sourceBinding)).toEqual(source.evidence.map(sourceBinding));
  expect(new Set(edited.evidence.map(evidence => evidence.id)).size).toBe(edited.evidence.length);
  for (const [index, evidence] of edited.evidence.entries()) {
    expect(evidence.id).not.toBe(source.evidence[index]!.id);
    expect(Number.isSafeInteger(evidence.recordedAt)).toBe(true);
    expect(evidence.relation).toBe('unverified');
    expect(evidence.relationBasis).toBe('none');
    expect(evidence.relationHistory).toBeUndefined();
    expect(evidence.legacyRelationHistory).toBeUndefined();
    expect(evidence.proposalId).toBeUndefined();
  }
}

async function expectConversationSelection(
  form: Locator, sessionId: string, version: number, messageId: string, quote: string,
): Promise<void> {
  await expect(form.getByRole('combobox', { name: 'Evidence type', exact: true })).toHaveValue('conversation');
  await expect(form.getByRole('combobox', { name: 'Conversation', exact: true })).toHaveValue(sessionId);
  await expect(form.getByRole('combobox', { name: 'Evidence version', exact: true })).toHaveValue(String(version), { timeout: 30_000 });
  const message = form.getByRole('combobox', { name: 'Cited message', exact: true });
  await expect(message).toHaveValue(messageId, { timeout: 30_000 });
  // These fixture excerpts occur within the message option's preview. Waiting
  // for the real text also waits out temporary unavailable or loading options.
  await expect(message.locator(`option[value="${messageId}"]`)).toContainText(quote, { timeout: 30_000 });
  await expect(form.getByRole('textbox', { name: 'Exact excerpt', exact: true })).toHaveValue(quote);
}

test('a signed task update preserves a historical non-first-message excerpt after the default conversation changes', async ({ page }) => {
  test.setTimeout(180_000);
  const sources = await conversations();
  const source = taskFixture('historical-progress', [await conversationEvidence(sources[1]!)]);
  let { dialog, projectId } = await restoreFixture(page, backupFixture(sources, [source]));
  await setupLocalProjectTrust(page, dialog);
  await factCard(dialog, source.id).getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(factCard(dialog, source.id)).toHaveClass(/\bconfirmed\b/, { timeout: 30_000 });
  await expect(factCard(dialog, source.id)).toContainText('Signed by this project’s local trusted key');
  const initial = (await readSnapshot(page, projectId)).facts.find(fact => fact.id === source.id)!;

  await page.reload();
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  dialog = page.getByRole('dialog', { name: 'Local project library', exact: true });
  await dialog.locator(`.project-list-item[data-project-id="${projectId}"]`).click();
  await dialog.getByRole('button', { name: 'Add fact', exact: true }).click();
  const blankForm = dialog.locator('.memory-form');
  await expect(blankForm.getByRole('combobox', { name: 'Conversation', exact: true })).toHaveValue(sources[0]!.id);
  await blankForm.getByRole('button', { name: 'Cancel', exact: true }).click();

  const form = await openTaskEditor(dialog, source.id);
  await expectConversationSelection(form, sources[1]!.id, 1, 'message-2', historicalQuote);
  await changeProgress(form, 'blocked');
  await expectConversationSelection(form, sources[1]!.id, 1, 'message-2', historicalQuote);
  const edited = await saveEditedFact(page, dialog, projectId, source.id, true);
  expect(edited.taskState).toBe('blocked');
  expect(edited.supersedes).toBe(source.id);
  expect(edited.confirmationTrust).toBe('authenticated');
  expectRetainedSources(initial, edited);
  const oldFact = (await readSnapshot(page, projectId)).facts.find(fact => fact.id === source.id)!;
  expect(oldFact.status).toBe('superseded');
  expect(oldFact.supersededBy).toBe(edited.id);
  expect(oldFact.evidence.map(sourceBinding)).toEqual(initial.evidence.map(sourceBinding));

  await page.reload();
  const persisted = (await readSnapshot(page, projectId)).facts.find(fact => fact.id === edited.id)!;
  expect(persisted.evidence.map(sourceBinding)).toEqual(edited.evidence.map(sourceBinding));
});

test('repository, test-result and source-free task edits retain their complete evidence fields', async ({ page }) => {
  test.setTimeout(180_000);
  const sources = await conversations();
  const kinds = ['repository', 'test', 'user'] as const;
  const facts = kinds.map(kind => taskFixture(`${kind}-progress`, [recordedEvidence(kind, `${kind}-source`)]));
  const { dialog, projectId } = await restoreFixture(page, backupFixture(sources, facts));
  for (const source of facts) {
    const initial = (await readSnapshot(page, projectId)).facts.find(fact => fact.id === source.id)!;
    const evidence = initial.evidence[0]!;
    const form = await openTaskEditor(dialog, source.id);
    await expect(form.getByRole('combobox', { name: 'Evidence type', exact: true })).toHaveValue(evidence.kind);
    if (evidence.kind !== 'user') {
      await expect(form.getByLabel('File path or result reference', { exact: true })).toHaveValue(evidence.reference);
      await expect(form.getByLabel('Commit SHA', { exact: true })).toHaveValue(evidence.commit!);
      await expect(form.getByRole('textbox', { name: 'Observed text or test output', exact: true })).toHaveValue(evidence.quote);
      if (evidence.kind === 'test') {
        await expect(form.getByLabel('Test command', { exact: true })).toHaveValue(evidence.command!);
      }
    } else {
      await expect(form.getByRole('combobox', { name: 'Conversation', exact: true })).toHaveCount(0);
    }
    await changeProgress(form, 'done');
    const edited = await saveEditedFact(page, dialog, projectId, source.id);
    expectRetainedSources(initial, edited);
    expect(edited.taskState).toBe('done');
    expect(edited.evidence[0]!.kind).toBe(evidence.kind);
  }
});

test('task edits preserve two, five, six and twenty ordered sources while clearing inherited relationship and proposal authority', async ({ page }) => {
  test.setTimeout(300_000);
  const sources = await conversations();
  const facts: ProjectMemoryFact[] = [];
  for (const count of [2, 5, 6, 20]) {
    const primary = await conversationEvidence(sources[1]!, 1, 2, historicalQuote, `primary-${count}`);
    primary.proposalId = `synthetic-proposal-${count}`;
    const evidence = [primary, ...Array.from({ length: count - 1 }, (_, index) =>
      recordedEvidence(index % 3 === 0 ? 'repository' : index % 3 === 1 ? 'test' : 'user', `extra-${count}-${index}`))];
    facts.push(taskFixture(`multi-${count}`, evidence));
  }
  const { dialog, projectId } = await restoreFixture(page, backupFixture(sources, facts));
  await setupLocalProjectTrust(page, dialog);
  for (const source of facts) {
    const card = factCard(dialog, source.id);
    await card.locator('.memory-evidence-relation select').first().selectOption('supports');
    await expect.poll(async () => (await readSnapshot(page, projectId)).facts
      .find(fact => fact.id === source.id)?.evidence[0]?.relationBasis, { timeout: 30_000 }).toBe('user_attestation');
    await expect(dialog.getByRole('button', { name: 'Add fact', exact: true })).toBeEnabled({ timeout: 30_000 });
    const initial = (await readSnapshot(page, projectId)).facts.find(fact => fact.id === source.id)!;
    expect(initial.evidence[0]!.relationHistory?.length).toBeGreaterThan(0);
    expect(initial.evidence[0]!.proposalId).toBe(`synthetic-proposal-${initial.evidence.length}`);
    const form = await openTaskEditor(dialog, source.id);
    await expectConversationSelection(form, sources[1]!.id, 1, 'message-2', historicalQuote);
    if (initial.evidence.length === 2) {
      const localizedForm = page.locator('.memory-form');
      for (const language of SUPPORTED_LANGUAGES) {
        const t = dictionary(language.code);
        await page.getByRole('combobox', { name: 'Language / 语言', exact: true }).selectOption(language.code);
        await expect(localizedForm.getByText(t.memoryEvidenceRetained.replace('{count}', '2'), { exact: true })).toBeVisible();
        await expect(localizedForm.getByText(t.memoryEvidenceRetainedHint, { exact: true })).toBeVisible();
        await expect(localizedForm.locator('.memory-unverified-note ul li')).toHaveText(initial.evidence.map(evidence =>
          evidence.reference + (evidence.kind === 'conversation' ? ` · ${t.projectVersion} ${evidence.version} · ${evidence.messageId}` : '')));
      }
      await page.getByRole('combobox', { name: 'Language / 语言', exact: true }).selectOption('en');
      await expectConversationSelection(form, sources[1]!.id, 1, 'message-2', historicalQuote);
    }
    await changeProgress(form, 'done');
    const edited = await saveEditedFact(page, dialog, projectId, source.id);
    expect(edited.evidence).toHaveLength(initial.evidence.length);
    expectRetainedSources(initial, edited);
    const original = (await readSnapshot(page, projectId)).facts.find(fact => fact.id === source.id)!;
    expect(original.evidence[0]!.relation).toBe('supports');
    expect(original.evidence[0]!.relationHistory).toEqual(initial.evidence[0]!.relationHistory);
  }
});

test('editing a primary citation retains the remaining ordered sources', async ({ page }) => {
  test.setTimeout(120_000);
  const sources = await conversations();
  const source = taskFixture('edited-primary', [
    await conversationEvidence(sources[1]!),
    recordedEvidence('repository', 'retained-repository'),
    recordedEvidence('test', 'retained-test'),
  ]);
  const { dialog, projectId } = await restoreFixture(page, backupFixture(sources, [source]));
  const initial = (await readSnapshot(page, projectId)).facts[0]!;
  const form = await openTaskEditor(dialog, source.id);
  await expectConversationSelection(form, sources[1]!.id, 1, 'message-2', historicalQuote);
  const changedQuote = `A UTF-8 prefix 文档 precedes ${historicalQuote}`;
  await form.getByRole('textbox', { name: 'Exact excerpt', exact: true }).fill(changedQuote);
  await expect(form.getByRole('textbox', { name: 'Exact excerpt', exact: true })).toHaveValue(changedQuote);
  await changeProgress(form, 'blocked');
  const edited = await saveEditedFact(page, dialog, projectId, source.id);
  expect(edited.evidence).toHaveLength(initial.evidence.length);
  expect(edited.evidence[0]).toMatchObject({ kind: 'conversation', sessionId: sources[1]!.id,
    version: 1, messageId: 'message-2', quote: changedQuote, bindingStatus: 'source_matched', relation: 'unverified', relationBasis: 'none' });
  expect(edited.evidence[0]!.quoteFingerprint).toBe(fingerprint(changedQuote));
  expect(edited.evidence.slice(1).map(sourceBinding)).toEqual(initial.evidence.slice(1).map(sourceBinding));
});

test('changing repository and test evidence to source-free clears hidden primary fields and retains secondary sources', async ({ page }) => {
  test.setTimeout(180_000);
  const sources = await conversations();
  const facts = (['repository', 'test'] as const).map(kind => taskFixture(`clear-${kind}`, [
    recordedEvidence(kind, `original-${kind}`), recordedEvidence('test', `secondary-${kind}`),
    recordedEvidence('repository', `last-${kind}`),
  ]));
  const { dialog, projectId } = await restoreFixture(page, backupFixture(sources, facts));
  for (const source of facts) {
    const initial = (await readSnapshot(page, projectId)).facts.find(fact => fact.id === source.id)!;
    const form = await openTaskEditor(dialog, source.id);
    await expect(form.getByLabel('File path or result reference', { exact: true })).toHaveValue(initial.evidence[0]!.reference);
    await form.getByRole('combobox', { name: 'Evidence type', exact: true }).selectOption('user');
    await expect(form.getByLabel('File path or result reference', { exact: true })).toHaveCount(0);
    await changeProgress(form, 'done');
    const edited = await saveEditedFact(page, dialog, projectId, source.id);
    expect(edited.evidence).toHaveLength(initial.evidence.length);
    expect(edited.evidence[0]).toMatchObject({ kind: 'user', reference: 'No source attached', quote: '',
      verification: 'unattached', bindingStatus: 'unverified', relation: 'unverified', relationBasis: 'none' });
    expect(edited.evidence[0]!.commit).toBeUndefined();
    expect(edited.evidence[0]!.command).toBeUndefined();
    expectRetainedSources({ ...initial, evidence: initial.evidence.slice(1) }, { ...edited, evidence: edited.evidence.slice(1) });
    expect((await readSnapshot(page, projectId)).facts.find(fact => fact.id === source.id)?.evidence).toEqual(initial.evidence);
  }
});

test('collapsing and cancelling edited cards reopen Add fact with cleared source fields and message search', async ({ page }) => {
  test.setTimeout(240_000);
  const sources = await conversations();
  const facts = [
    taskFixture('draft-repository', [recordedEvidence('test', 'dirty-primary'), recordedEvidence('repository', 'dirty-secondary')]),
    taskFixture('draft-conversation', [await conversationEvidence(sources[1]!), recordedEvidence('test', 'dirty-conversation-secondary')]),
  ];
  const { dialog, projectId } = await restoreFixture(page, backupFixture(sources, facts));
  const initial = await readSnapshot(page, projectId);
  for (const source of facts) {
    for (const closeWithAdd of [true, false]) {
      const editing = await openTaskEditor(dialog, source.id);
      if (source.evidence[0]!.kind === 'conversation') {
        await expectConversationSelection(editing, sources[1]!.id, 1, 'message-2', historicalQuote);
        await editing.getByRole('textbox', { name: 'Find a message', exact: true }).fill('a stale search with no matches');
      } else {
        await expect(editing.getByLabel('File path or result reference', { exact: true })).toHaveValue(source.evidence[0]!.reference);
        await expect(editing.getByLabel('Test command', { exact: true })).toHaveValue(source.evidence[0]!.command!);
      }
      await expect(editing.locator('.memory-unverified-note ul li')).toHaveCount(2);
      await (closeWithAdd ? dialog.getByRole('button', { name: 'Add fact', exact: true })
        : editing.getByRole('button', { name: 'Cancel', exact: true })).click();
      await expect(editing).toHaveCount(0);
      await dialog.getByRole('button', { name: 'Add fact', exact: true }).click();
      const blank = dialog.locator('.memory-form');
      await expect(blank.getByRole('textbox', { name: 'Topic', exact: true })).toHaveValue('');
      await expect(blank.getByRole('textbox', { name: 'Fact or current state', exact: true })).toHaveValue('');
      await expectConversationSelection(blank, sources[0]!.id, 1, 'message-1', '');
      await expect(blank.getByRole('combobox', { name: 'Cited message', exact: true }).locator('option:checked'))
        .toContainText('Default A first message');
      await expect(blank.getByRole('textbox', { name: 'Find a message', exact: true })).toHaveValue('');
      await expect(blank.locator('.memory-unverified-note ul li')).toHaveCount(0);
      await blank.getByRole('combobox', { name: 'Evidence type', exact: true }).selectOption('test');
      for (const label of ['File path or result reference', 'Commit SHA', 'Test command', 'Observed text or test output']) {
        await expect(blank.getByLabel(label, { exact: true })).toHaveValue('');
      }
      await blank.getByRole('button', { name: 'Cancel', exact: true }).click();
      await expect(blank).toHaveCount(0);
      expect(await readSnapshot(page, projectId)).toEqual(initial);
    }
  }
});

test('reconsidering a rejected historical task keeps its citations and creates a pending review item', async ({ page }) => {
  test.setTimeout(120_000);
  const sources = await conversations();
  const source = taskFixture('rejected-history', [
    await conversationEvidence(sources[1]!), recordedEvidence('test', 'rejected-test'),
  ], true);
  const { dialog, projectId } = await restoreFixture(page, backupFixture(sources, [source]));
  const initial = (await readSnapshot(page, projectId)).facts[0]!;
  await factCard(dialog, source.id).getByRole('button', { name: 'Reconsider as a new review item', exact: true }).click();
  const form = dialog.locator('.memory-form');
  await expectConversationSelection(form, sources[1]!.id, 1, 'message-2', historicalQuote);
  await expect(form.getByRole('button', { name: 'Confirm and save', exact: true })).toBeDisabled();
  const candidate = await saveEditedFact(page, dialog, projectId, source.id);
  expect(candidate.status).toBe('needs-review');
  expect(candidate.reconsiders).toBe(source.id);
  expect(candidate.confirmationEventId).toBeUndefined();
  expectRetainedSources(initial, candidate);
  const snapshot = await readSnapshot(page, projectId);
  expect(snapshot.facts.find(fact => fact.id === source.id)?.status).toBe('rejected');
  expect(snapshot.eventIds).toEqual([]);
});

test('missing citations and source races fail before publishing another fact', async ({ page }) => {
  test.setTimeout(300_000);
  const sources = await conversations();
  const missing = taskFixture('missing-citation', [await conversationEvidence(sources[1]!)]);
  const missingSecondary = taskFixture('missing-secondary', [
    recordedEvidence('repository', 'valid-primary'), await conversationEvidence(sources[1]!, 1, 2, historicalQuote, 'missing-secondary-source'),
  ]);
  const missingSession = taskFixture('missing-session', [
    await conversationEvidence(sources[1]!, 2, 2, 'Current revision 2 deliberately changes the historical claim.', 'missing-session-source'),
  ]);
  const changed = taskFixture('concurrent-source', [recordedEvidence('repository', 'concurrent-repository')]);
  const inFlight = taskFixture('inflight-source', [
    recordedEvidence('repository', 'inflight-repository'), recordedEvidence('test', 'inflight-test'),
  ]);
  const { dialog, projectId } = await restoreFixture(page, backupFixture(sources, [missing, missingSecondary, missingSession, changed, inFlight]));
  await page.evaluate(async id => {
    const request = indexedDB.open('threadpack-project-library');
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const transaction = database.transaction(['revisions'], 'readwrite');
      const completed = new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onabort = () => reject(transaction.error);
        transaction.onerror = () => reject(transaction.error);
      });
      transaction.objectStore('revisions').delete([id, 'history-b', 1]);
      await completed;
    } finally { database.close(); }
  }, projectId);
  let form = await openTaskEditor(dialog, missing.id);
  const message = form.getByRole('combobox', { name: 'Cited message', exact: true });
  await expect(message).toHaveValue('message-2');
  await expect(message.locator('option:checked')).toContainText(/unavailable/i);
  await changeProgress(form, 'done');
  const beforeMissingSave = await readSnapshot(page, projectId);
  const saveReview = form.getByRole('button', { name: 'Save for review', exact: true });
  await saveReview.click();
  await expect(dialog.locator('.project-memory > .project-error[role="alert"]'))
    .toContainText(/unavailable|missing|integrity/i, { timeout: 30_000 });
  await expect(saveReview).toBeEnabled({ timeout: 30_000 });
  await expect(form).toBeVisible();
  expect(await readSnapshot(page, projectId)).toEqual(beforeMissingSave);
  await form.getByRole('button', { name: 'Cancel', exact: true }).click();

  form = await openTaskEditor(dialog, missingSecondary.id);
  await expect(form.getByLabel('File path or result reference', { exact: true })).toHaveValue(missingSecondary.evidence[0]!.reference);
  await changeProgress(form, 'done');
  const beforeSecondarySave = await readSnapshot(page, projectId);
  await form.getByRole('button', { name: 'Save for review', exact: true }).click();
  await expect(dialog.locator('.project-memory > .project-error[role="alert"]'))
    .toContainText(/unavailable|missing|integrity/i, { timeout: 30_000 });
  await expect(form.getByRole('button', { name: 'Save for review', exact: true })).toBeEnabled({ timeout: 30_000 });
  expect(await readSnapshot(page, projectId)).toEqual(beforeSecondarySave);
  await form.getByRole('button', { name: 'Cancel', exact: true }).click();

  const missingSessionRevisionExists = await page.evaluate(async id => {
    const request = indexedDB.open('threadpack-project-library');
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const transaction = database.transaction(['sessions', 'revisions'], 'readwrite');
      const completed = new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onabort = () => reject(transaction.error);
        transaction.onerror = () => reject(transaction.error);
      });
      const revision = transaction.objectStore('revisions').get([id, 'history-b', 2]);
      let exists = false;
      revision.onsuccess = () => { exists = !!revision.result; };
      transaction.objectStore('sessions').delete(`${id}\0history-b`);
      await completed;
      return exists;
    } finally { database.close(); }
  }, projectId);
  expect(missingSessionRevisionExists).toBe(true);
  form = await openTaskEditor(dialog, missingSession.id);
  await expect(form.getByRole('combobox', { name: 'Cited message', exact: true }).locator('option:checked'))
    .toContainText(/unavailable/i, { timeout: 30_000 });
  await changeProgress(form, 'done');
  const beforeSessionSave = await readSnapshot(page, projectId);
  await form.getByRole('button', { name: 'Save for review', exact: true }).click();
  await expect(dialog.locator('.project-memory > .project-error[role="alert"]'))
    .toContainText(/unavailable|missing|integrity/i, { timeout: 30_000 });
  await expect(form.getByRole('button', { name: 'Save for review', exact: true })).toBeEnabled({ timeout: 30_000 });
  expect(await readSnapshot(page, projectId)).toEqual(beforeSessionSave);
  await form.getByRole('button', { name: 'Cancel', exact: true }).click();

  form = await openTaskEditor(dialog, changed.id);
  await changeProgress(form, 'blocked');
  await page.evaluate(async ({ id, factId }) => {
    const request = indexedDB.open('threadpack-project-library');
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const transaction = database.transaction(['memory'], 'readwrite');
      const completed = new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onabort = () => reject(transaction.error);
        transaction.onerror = () => reject(transaction.error);
      });
      const store = transaction.objectStore('memory');
      const operation = store.get(`${id}\0${factId}`);
      operation.onsuccess = () => {
        const fact = operation.result as ProjectMemoryFact;
        fact.statement = 'A concurrent editor changed this synthetic source.';
        fact.revision = (fact.revision ?? 1) + 1;
        fact.updatedAt++;
        store.put(fact);
      };
      await completed;
    } finally { database.close(); }
  }, { id: projectId, factId: changed.id });
  const beforeConcurrentSave = await readSnapshot(page, projectId);
  await form.getByRole('button', { name: 'Save for review', exact: true }).click();
  await expect(dialog.locator('.project-memory > .project-error[role="alert"]'))
    .toContainText(/changed|reopen/i, { timeout: 30_000 });
  await expect(form.getByRole('button', { name: 'Save for review', exact: true })).toBeEnabled({ timeout: 30_000 });
  await expect(form).toBeVisible();
  expect(await readSnapshot(page, projectId)).toEqual(beforeConcurrentSave);
  await form.getByRole('button', { name: 'Cancel', exact: true }).click();

  form = await openTaskEditor(dialog, inFlight.id);
  await changeProgress(form, 'done');
  await page.evaluate(sourceKey => {
    const testWindow = window as Window & {
      __changedSourceReadHeld?: boolean;
      __changedSourceReadComplete?: boolean;
      __releaseChangedSourceRead?: () => void;
    };
    const originalGet = IDBObjectStore.prototype.get;
    let selected = false;
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    testWindow.__changedSourceReadHeld = false;
    testWindow.__changedSourceReadComplete = false;
    testWindow.__releaseChangedSourceRead = () => {
      IDBObjectStore.prototype.get = originalGet;
      release();
    };
    IDBObjectStore.prototype.get = function (key: IDBValidKey | IDBKeyRange) {
      const request = originalGet.call(this, key);
      if (!selected && this.name === 'memory' && this.transaction.mode === 'readonly' && key === sourceKey) {
        selected = true;
        this.transaction.addEventListener('complete', () => {
          testWindow.__changedSourceReadComplete = true;
        }, { once: true });
        Object.defineProperty(request, 'onsuccess', {
          configurable: true,
          set(listener: ((this: IDBRequest, event: Event) => unknown) | null) {
            if (!listener) return;
            request.addEventListener('success', event => {
              testWindow.__changedSourceReadHeld = true;
              void gate.then(() => listener.call(request, event));
            }, { once: true });
          },
        });
      }
      return request;
    };
  }, `${projectId}\0${inFlight.id}`);
  try {
    await form.getByRole('button', { name: 'Save for review', exact: true }).click();
    await expect.poll(() => page.evaluate(() => {
      const testWindow = window as Window & { __changedSourceReadHeld?: boolean; __changedSourceReadComplete?: boolean };
      return testWindow.__changedSourceReadHeld && testWindow.__changedSourceReadComplete;
    }), { timeout: 30_000 }).toBe(true);
    const beforeMutation = (await readSnapshot(page, projectId)).facts.find(fact => fact.id === inFlight.id)!;
    // Mutate a retained secondary source after its real readonly snapshot was
    // taken. Keep revision and updatedAt fixed to exercise the full comparison.
    await page.evaluate(async ({ id, factId }) => {
      const request = indexedDB.open('threadpack-project-library');
      const database = await new Promise<IDBDatabase>((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      try {
        const transaction = database.transaction(['memory'], 'readwrite');
        const completed = new Promise<void>((resolve, reject) => {
          transaction.oncomplete = () => resolve();
          transaction.onabort = () => reject(transaction.error);
          transaction.onerror = () => reject(transaction.error);
        });
        const store = transaction.objectStore('memory');
        const operation = store.get(`${id}\0${factId}`);
        operation.onsuccess = () => {
          const fact = operation.result as ProjectMemoryFact;
          fact.evidence[1]!.quote = 'A concurrent operation changed this retained test result.';
          store.put(fact);
        };
        await completed;
      } finally { database.close(); }
    }, { id: projectId, factId: inFlight.id });
    const beforeResume = await readSnapshot(page, projectId);
    const mutated = beforeResume.facts.find(fact => fact.id === inFlight.id)!;
    expect(mutated.revision).toBe(beforeMutation.revision);
    expect(mutated.updatedAt).toBe(beforeMutation.updatedAt);
    expect(mutated.evidence[1]!.quote).not.toBe(beforeMutation.evidence[1]!.quote);
    await page.evaluate(() => (window as Window & { __releaseChangedSourceRead?: () => void }).__releaseChangedSourceRead?.());
    await expect(dialog.locator('.project-memory > .project-error[role="alert"]'))
      .toContainText(/changed|reopen/i, { timeout: 30_000 });
    await expect(form.getByRole('button', { name: 'Save for review', exact: true })).toBeEnabled({ timeout: 30_000 });
    await expect(form).toBeVisible();
    expect(await readSnapshot(page, projectId)).toEqual(beforeResume);
  } finally {
    await page.evaluate(() => (window as Window & { __releaseChangedSourceRead?: () => void }).__releaseChangedSourceRead?.());
  }
});

test('a saved revision changing after its real read prevents an evidence edit from publishing', async ({ page }) => {
  test.setTimeout(180_000);
  const sources = await conversations();
  const source = taskFixture('revision-race', [await conversationEvidence(sources[1]!)]);
  const { dialog, projectId } = await restoreFixture(page, backupFixture(sources, [source]));
  await setupLocalProjectTrust(page, dialog);
  const form = await openTaskEditor(dialog, source.id);
  await expectConversationSelection(form, sources[1]!.id, 1, 'message-2', historicalQuote);
  await changeProgress(form, 'done');
  await page.evaluate(({ id, factId }) => {
    const testWindow = window as Window & {
      __changedRevisionReadHeld?: boolean;
      __changedRevisionReadComplete?: boolean;
      __changedRevisionPreparationStarted?: boolean;
      __releaseChangedRevisionRead?: () => void;
    };
    const originalGet = IDBObjectStore.prototype.get;
    let selected = false;
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    testWindow.__changedRevisionReadHeld = false;
    testWindow.__changedRevisionReadComplete = false;
    testWindow.__changedRevisionPreparationStarted = false;
    testWindow.__releaseChangedRevisionRead = () => {
      IDBObjectStore.prototype.get = originalGet;
      release();
    };
    IDBObjectStore.prototype.get = function (key: IDBValidKey | IDBKeyRange) {
      const request = originalGet.call(this, key);
      if (this.name === 'memory' && this.transaction.mode === 'readonly' && key === `${id}\0${factId}`) {
        testWindow.__changedRevisionPreparationStarted = true;
      }
      if (testWindow.__changedRevisionPreparationStarted && !selected && this.name === 'revisions' && this.transaction.mode === 'readonly'
        && Array.isArray(key) && key[0] === id && key[1] === 'history-b' && key[2] === 1) {
        selected = true;
        this.transaction.addEventListener('complete', () => {
          testWindow.__changedRevisionReadComplete = true;
        }, { once: true });
        Object.defineProperty(request, 'onsuccess', {
          configurable: true,
          set(listener: ((this: IDBRequest, event: Event) => unknown) | null) {
            if (!listener) return;
            request.addEventListener('success', event => {
              testWindow.__changedRevisionReadHeld = true;
              void gate.then(() => listener.call(request, event));
            }, { once: true });
          },
        });
      }
      return request;
    };
  }, { id: projectId, factId: source.id });
  try {
    await form.getByRole('button', { name: 'Save for review', exact: true }).click();
    await expect.poll(() => page.evaluate(() => {
      const testWindow = window as Window & {
        __changedRevisionReadHeld?: boolean;
        __changedRevisionReadComplete?: boolean;
        __changedRevisionPreparationStarted?: boolean;
      };
      return testWindow.__changedRevisionPreparationStarted && testWindow.__changedRevisionReadHeld && testWindow.__changedRevisionReadComplete;
    }), { timeout: 30_000 }).toBe(true);
    const beforeMutation = await readSnapshot(page, projectId);
    // The application already holds the original revision result. Rewrite its
    // stored bytes in a separate transaction while keeping its metadata fixed.
    const mutation = await page.evaluate(async id => {
      const request = indexedDB.open('threadpack-project-library');
      const database = await new Promise<IDBDatabase>((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      try {
        const transaction = database.transaction(['revisions'], 'readwrite');
        const completed = new Promise<void>((resolve, reject) => {
          transaction.oncomplete = () => resolve();
          transaction.onabort = () => reject(transaction.error);
          transaction.onerror = () => reject(transaction.error);
        });
        const store = transaction.objectStore('revisions');
        const operation = store.get([id, 'history-b', 1]);
        const result: { value: { version: number; fingerprint: string; before: string; after: string } | null } = { value: null };
        operation.onsuccess = () => {
          const revision = operation.result;
          const before = revision.content as string;
          revision.content = before.replace('the second-message historical evidence', 'a concurrently rewritten historical message');
          result.value = { version: revision.version, fingerprint: revision.fingerprint, before, after: revision.content };
          store.put(revision);
        };
        await completed;
        return result.value;
      } finally { database.close(); }
    }, projectId);
    expect(mutation).toMatchObject({ version: 1, fingerprint: sources[1]!.revisions[0]!.fingerprint });
    expect(mutation!.after).not.toBe(mutation!.before);
    const beforeResume = await readSnapshot(page, projectId);
    expect(beforeResume).toEqual(beforeMutation);
    await page.evaluate(() => (window as Window & { __releaseChangedRevisionRead?: () => void }).__releaseChangedRevisionRead?.());
    await expect(dialog.locator('.project-memory > .project-error[role="alert"]'))
      .toContainText('The saved evidence version is unavailable or changed. Reopen it before saving this fact.', { timeout: 30_000 });
    await expect(form.getByRole('button', { name: 'Save for review', exact: true })).toBeEnabled({ timeout: 30_000 });
    await expect(form).toBeVisible();
    expect(await readSnapshot(page, projectId)).toEqual(beforeResume);
  } finally {
    await page.evaluate(() => (window as Window & { __releaseChangedRevisionRead?: () => void }).__releaseChangedRevisionRead?.());
  }
});

test('a citation after message one hundred stays selectable and late reads cannot overwrite another task editor', async ({ page }) => {
  test.setTimeout(240_000);
  const sources = await conversations(true);
  const farCitation = taskFixture('far-citation', [
    await conversationEvidence(sources[1]!, 1, 103, lastPageQuote, 'far-message'),
  ]);
  const otherCitation = taskFixture('other-citation', [
    await conversationEvidence(sources[0]!, 1, 2, 'second message is valid evidence', 'other-message'),
  ]);
  const sameVersionQuote = 'Historical message 3 contains its own unique synthetic evidence.';
  const sameVersionCitation = taskFixture('same-version-citation', [
    await conversationEvidence(sources[1]!, 1, 3, sameVersionQuote, 'same-version-message'),
  ]);
  const { dialog, projectId } = await restoreFixture(page, backupFixture(sources, [farCitation, otherCitation, sameVersionCitation]));
  const loadedForm = await openTaskEditor(dialog, farCitation.id);
  await expectConversationSelection(loadedForm, sources[1]!.id, 1, 'message-103', lastPageQuote);
  await expect(loadedForm.getByRole('combobox', { name: 'Cited message', exact: true }).locator('option[value="message-103"]'))
    .toContainText(lastPageQuote);
  await loadedForm.getByRole('button', { name: 'Cancel', exact: true }).click();
  for (const target of [
    { fact: otherCitation, sessionId: sources[0]!.id, messageId: 'message-2', quote: 'second message is valid evidence' },
    { fact: sameVersionCitation, sessionId: sources[1]!.id, messageId: 'message-3', quote: sameVersionQuote },
  ]) {
    const initial = (await readSnapshot(page, projectId)).facts.find(fact => fact.id === target.fact.id)!;
    const targetForm = await openTaskEditor(dialog, target.fact.id);
    await expectConversationSelection(targetForm, target.sessionId, 1, target.messageId, target.quote);
    await targetForm.getByRole('button', { name: 'Cancel', exact: true }).click();
    await page.evaluate(() => {
      const testWindow = window as Window & {
        __evidenceHeldReads?: number;
        __evidenceDeliveredReads?: number;
        __releaseEvidenceReads?: () => void;
      };
      const originalGet = IDBObjectStore.prototype.get;
      let selected = false;
      let release!: () => void;
      const gate = new Promise<void>(resolve => { release = resolve; });
      testWindow.__evidenceHeldReads = 0;
      testWindow.__evidenceDeliveredReads = 0;
      testWindow.__releaseEvidenceReads = () => {
        IDBObjectStore.prototype.get = originalGet;
        release();
      };
      // Real IndexedDB reads finish normally. Only delivery of the old editor's
      // success callback waits so the second card, even on the same version, loads.
      IDBObjectStore.prototype.get = function (key: IDBValidKey | IDBKeyRange) {
        const request = originalGet.call(this, key);
        if (!selected && this.name === 'revisions' && Array.isArray(key) && key[1] === 'history-b' && key[2] === 1) {
          selected = true;
          Object.defineProperty(request, 'onsuccess', {
            configurable: true,
            set(listener: ((this: IDBRequest, event: Event) => unknown) | null) {
              if (!listener) return;
              request.addEventListener('success', event => {
                testWindow.__evidenceHeldReads!++;
                void gate.then(() => {
                  listener.call(request, event);
                  testWindow.__evidenceDeliveredReads!++;
                });
              }, { once: true });
            },
          });
        }
        return request;
      };
    });
    try {
      const form = await openTaskEditor(dialog, farCitation.id);
      await expect.poll(() => page.evaluate(() =>
        (window as Window & { __evidenceHeldReads?: number }).__evidenceHeldReads ?? 0)).toBeGreaterThan(0);
      const farMessage = form.getByRole('combobox', { name: 'Cited message', exact: true });
      await expect(farMessage).toHaveValue('message-103');
      await expect(farMessage.locator('option[value="message-103"]')).toHaveCount(1);

      await factCard(dialog, target.fact.id).getByRole('button', { name: 'Update task', exact: true }).click();
      await expect(form.getByRole('textbox', { name: 'Topic', exact: true })).toHaveValue(target.fact.topic);
      await expectConversationSelection(form, target.sessionId, 1, target.messageId, target.quote);
      await page.evaluate(async () => {
        const testWindow = window as Window & { __releaseEvidenceReads?: () => void };
        testWindow.__releaseEvidenceReads?.();
        await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      });
      await expect.poll(() => page.evaluate(() => {
        const testWindow = window as Window & { __evidenceHeldReads?: number; __evidenceDeliveredReads?: number };
        return testWindow.__evidenceDeliveredReads === testWindow.__evidenceHeldReads;
      })).toBe(true);
      await expectConversationSelection(form, target.sessionId, 1, target.messageId, target.quote);
      await changeProgress(form, 'done');
      const edited = await saveEditedFact(page, dialog, projectId, target.fact.id);
      expectRetainedSources(initial, edited);
      expect((await readSnapshot(page, projectId)).facts.filter(fact => fact.topic === farCitation.topic)).toHaveLength(1);
    } finally {
      await page.evaluate(() => (window as Window & { __releaseEvidenceReads?: () => void }).__releaseEvidenceReads?.());
    }
  }
});
