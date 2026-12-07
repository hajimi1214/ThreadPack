import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { resolve } from 'node:path';
import { writeFile } from 'node:fs/promises';
import type { SharedConnectionHarness } from '../../docs/release/evidence/ultimate-stage7/shared-connection-generation-20261208/test-browser-harness';

const evidence = resolve('docs/release/evidence/ultimate-stage7/shared-connection-generation-20261208');
const browserHarness = resolve(evidence, 'local-run-1/test-browser-harness.js');
const caseResults: Array<{ caseId: string; status: 'passed'; detail: string }> = [];

test.use({ serviceWorkers: 'block', screenshot: 'off', video: 'off', trace: 'off' });

async function openHarness(page: Page) {
  await page.route('**/__threadpack-shared-generation-test__', route => route.fulfill({
    status: 200, contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><title>Synthetic store race test</title>',
  }));
  await page.goto('/__threadpack-shared-generation-test__');
  await page.addScriptTag({ path: browserHarness });
}

async function snapshot(page: Page, projectId: string) {
  return page.evaluate(id => window.__sharedConnectionHarness.rawSnapshot(id), projectId);
}

type Fixture = Awaited<ReturnType<SharedConnectionHarness['fixture']>>;
async function fixture(page: Page, label: string): Promise<Fixture> {
  return page.evaluate(value => window.__sharedConnectionHarness.fixture(value), label);
}

async function connectBackup(page: Page, projectId: string, name: string) {
  return page.evaluate(async ({ id, filename }) => {
    const harness = window.__sharedConnectionHarness;
    return harness.store.connectSharedProjectBackup(id, await harness.fileHandle(filename));
  }, { id: projectId, filename: name });
}

async function connectInbox(page: Page, projectId: string, name: string) {
  return page.evaluate(async ({ id, filename }) => {
    const harness = window.__sharedConnectionHarness;
    return harness.store.connectSharedProjectInbox(id, await harness.fileHandle(filename));
  }, { id: projectId, filename: name });
}

async function proposal(page: Page, value: Fixture, label: string) {
  return page.evaluate(({ row, name }) => window.__sharedConnectionHarness.proposal(
    row.projectId, row.sessionId, row.sessionVersion, name), { row: value, name: label });
}

async function writeInbox(page: Page, name: string, text: string) {
  await page.evaluate(({ filename, content }) => window.__sharedConnectionHarness.writeFile(filename, content),
    { filename: name, content: text });
}

async function startPausedSync(page: Page, projectId: string, name: string) {
  await page.evaluate(({ id, filename }) => {
    const harness = window.__sharedConnectionHarness;
    harness.armCloseGate(filename);
    harness.startOperation('sync', id);
  }, { id: projectId, filename: name });
  expect(await page.evaluate(() => window.__sharedConnectionHarness.waitForGate()), 'The real old writer must reach close.').toEqual({ entered: true });
}

async function releaseAndFinish(page: Page) {
  await page.evaluate(() => window.__sharedConnectionHarness.releaseGate());
  return page.evaluate(() => window.__sharedConnectionHarness.finishOperation());
}

test('real OPFS connection generations reject late cross-page sync and inbox completions', async ({ context, page }, testInfo) => {
  test.setTimeout(75_000);
  const secondPage = await context.newPage();
  const observations: Record<string, unknown> = {
    scope: 'Test-only bundle of real source store; same-origin Chromium pages; actual IndexedDB and OPFS. No built Web UI button flow.',
    expiryBoundary: 'Initial memory expiry is independent. D snapshots only the guarded import stores after replacement.',
  };
  try {
    await Promise.all([openHarness(page), openHarness(secondPage)]);
    expect(await page.evaluate(() => window.__sharedConnectionHarness.capabilities()), 'Real OPFS permissions must be available; no permission mock or silent skip.').toEqual({
      secureContext: true, storageDirectory: true, createWritable: true,
      queryPermission: true, requestPermission: true, readWritePermission: 'granted',
    });

    await test.step('A: legacy generations upgrade; disconnect while old close is paused', async () => {
      const row = await fixture(page, 'A');
      await connectBackup(page, row.projectId, 'a-backup.jsonl');
      await connectInbox(page, row.projectId, 'a-inbox.jsonl');
      await page.evaluate(async id => {
        const harness = window.__sharedConnectionHarness;
        await harness.removeLegacyGenerations(id);
      }, row.projectId);
      const legacy = await snapshot(page, row.projectId);
      expect([legacy.shared?.connectionId, legacy.shared?.inboxConnectionId]).toEqual([null, null]);
      await page.evaluate(id => window.__sharedConnectionHarness.store.syncSharedProjectBackup(id), row.projectId);
      const upgraded = await snapshot(page, row.projectId);
      expect(upgraded.shared?.connectionId).toEqual(expect.any(String));
      expect(upgraded.shared?.inboxConnectionId).toEqual(expect.any(String));
      expect(await page.evaluate(id => window.__sharedConnectionHarness.sharedHandlesMatch(id, 'a-backup.jsonl', 'a-inbox.jsonl'), row.projectId)).toBe(true);
      await startPausedSync(page, row.projectId, 'a-backup.jsonl');
      await secondPage.evaluate(id => window.__sharedConnectionHarness.store.disconnectSharedProjectBackup(id), row.projectId);
      expect((await snapshot(secondPage, row.projectId)).shared).toBeNull();
      const completion = await releaseAndFinish(page);
      expect(completion).toMatchObject({ ok: true, result: { connected: false, state: 'disconnected' } });
      expect((await snapshot(secondPage, row.projectId)).shared, 'An old close must not resurrect a disconnected row.').toBeNull();
      observations.A = { legacy, upgraded, completion, sharedAfter: null };
      caseResults.push({ caseId: 'A', status: 'passed', detail: 'Both legacy generations upgraded with real handles; cross-page disconnect remained absent after actual old close.' });
    });

    await test.step('B: old sync preserves replacement inbox generation, handle, cursor and update', async () => {
      const row = await fixture(page, 'B');
      await connectBackup(page, row.projectId, 'b-backup.jsonl');
      await connectInbox(page, row.projectId, 'b-old-inbox.jsonl');
      const before = await snapshot(page, row.projectId);
      const candidate = await proposal(page, row, 'B-replacement');
      await writeInbox(secondPage, 'b-new-inbox.jsonl', candidate.line);
      await startPausedSync(page, row.projectId, 'b-backup.jsonl');
      expect(await connectInbox(secondPage, row.projectId, 'b-new-inbox.jsonl')).toMatchObject({ imported: 1, pending: 1, changed: true });
      const replaced = await snapshot(secondPage, row.projectId);
      expect(replaced.shared?.connectionId).toBe(before.shared?.connectionId);
      expect(replaced.shared?.inboxConnectionId).not.toBe(before.shared?.inboxConnectionId);
      expect(replaced.shared?.inboxReadOffset).toBe(Buffer.byteLength(candidate.line, 'utf8'));
      const completion = await releaseAndFinish(page);
      expect(completion).toMatchObject({ ok: true, result: { connected: true, filename: 'b-backup.jsonl', inboxFilename: 'b-new-inbox.jsonl' } });
      const after = await snapshot(secondPage, row.projectId);
      expect(after.shared).toMatchObject({ connectionId: replaced.shared?.connectionId,
        inboxConnectionId: replaced.shared?.inboxConnectionId, inboxFilename: 'b-new-inbox.jsonl',
        inboxReadOffset: replaced.shared?.inboxReadOffset });
      expect(after.updates).toEqual(replaced.updates);
      expect(await secondPage.evaluate(id => window.__sharedConnectionHarness.sharedHandlesMatch(id, 'b-backup.jsonl', 'b-new-inbox.jsonl'), row.projectId)).toBe(true);
      observations.B = { before, replaced, after, completion };
      caseResults.push({ caseId: 'B', status: 'passed', detail: 'A real evidence-bound replacement candidate advanced the cursor; old sync preserved its new inbox handle, generation, cursor and update.' });
    });

    await test.step('C: old sync cannot overwrite new backup connection or its file', async () => {
      const row = await fixture(page, 'C');
      await connectBackup(page, row.projectId, 'c-old-backup.jsonl');
      const before = await snapshot(page, row.projectId);
      await startPausedSync(page, row.projectId, 'c-old-backup.jsonl');
      await secondPage.evaluate(id => window.__sharedConnectionHarness.store.updateProject(id, { summary: 'Synthetic replacement backup content.' }), row.projectId);
      expect(await connectBackup(secondPage, row.projectId, 'c-new-backup.jsonl')).toMatchObject({ connected: true, state: 'current', filename: 'c-new-backup.jsonl' });
      const replaced = await snapshot(secondPage, row.projectId);
      const newFileBefore = await secondPage.evaluate(() => window.__sharedConnectionHarness.fileText('c-new-backup.jsonl'));
      expect(replaced.shared?.connectionId).not.toBe(before.shared?.connectionId);
      expect(newFileBefore).toContain('Synthetic replacement backup content.');
      const completion = await releaseAndFinish(page);
      expect(completion).toMatchObject({ ok: true, result: { connected: true, state: 'current', filename: 'c-new-backup.jsonl' } });
      const after = await snapshot(secondPage, row.projectId);
      expect(after).toEqual(replaced);
      expect(await secondPage.evaluate(() => window.__sharedConnectionHarness.fileText('c-new-backup.jsonl'))).toBe(newFileBefore);
      expect(await secondPage.evaluate(id => window.__sharedConnectionHarness.sharedHandlesMatch(id, 'c-new-backup.jsonl'), row.projectId)).toBe(true);
      observations.C = { before, replaced, after, completion, newFileBytes: Buffer.byteLength(newFileBefore, 'utf8') };
      caseResults.push({ caseId: 'C', status: 'passed', detail: 'New backup generation, real handle, entire row and new file bytes survived old actual close.' });
    });

    await test.step('D: old valid inbox read rejects before candidate, review, claim or cursor writes', async () => {
      const row = await fixture(page, 'D');
      await connectBackup(page, row.projectId, 'd-backup.jsonl');
      const seed = await proposal(page, row, 'D-review-seed');
      await writeInbox(page, 'd-old-inbox.jsonl', seed.line);
      expect(await connectInbox(page, row.projectId, 'd-old-inbox.jsonl')).toMatchObject({ imported: 1, pending: 1 });
      const oldBinding = await snapshot(page, row.projectId);
      const delayed = await proposal(page, row, 'D-delayed');
      await writeInbox(page, 'd-old-inbox.jsonl', seed.line + delayed.line);
      await page.evaluate(({ id, filename }) => {
        const harness = window.__sharedConnectionHarness;
        harness.armReadGate(filename);
        harness.startOperation('import', id);
      }, { id: row.projectId, filename: 'd-old-inbox.jsonl' });
      expect(await page.evaluate(() => window.__sharedConnectionHarness.waitForGate())).toEqual({ entered: true });
      await connectInbox(secondPage, row.projectId, 'd-new-inbox.jsonl');
      // Seed an interrupted review only after the valid new import, so that the
      // stale old import is the sole operation that could recover this row.
      await secondPage.evaluate(({ id, proposalId }) => window.__sharedConnectionHarness.markSyntheticReviewInterrupted(id, proposalId),
        { id: row.projectId, proposalId: seed.id });
      const baseline = await snapshot(secondPage, row.projectId);
      expect(baseline.shared?.connectionId).toBe(oldBinding.shared?.connectionId);
      expect(baseline.shared?.inboxConnectionId).not.toBe(oldBinding.shared?.inboxConnectionId);
      expect(baseline.shared?.inboxReadOffset).toBe(0);
      expect(baseline.updates).toHaveLength(1);
      expect(baseline.updates[0]).toMatchObject({ id: seed.id, status: 'reviewing' });
      expect(baseline.claims).toEqual([]);
      const completion = await releaseAndFinish(page);
      expect(completion).toEqual({ ok: false, error: 'The shared project connection changed. Retry the operation.' });
      const after = await snapshot(secondPage, row.projectId);
      expect(after, 'Stale import must leave the project, shared cursor, candidates, interrupted review and claims unchanged.').toEqual(baseline);
      expect(after.updates.some(update => update.id === delayed.id)).toBe(false);
      expect(await secondPage.evaluate(id => window.__sharedConnectionHarness.sharedHandlesMatch(id, 'd-backup.jsonl', 'd-new-inbox.jsonl'), row.projectId)).toBe(true);
      observations.D = { oldBinding, baseline, after, completion, delayedCandidateId: delayed.id,
        claimBoundary: 'Claims remained empty; no nonempty eligible task-claim event fixture was executed.' };
      caseResults.push({ caseId: 'D', status: 'passed', detail: 'A valid late candidate rejected on inbox generation mismatch; project, shared cursor, full updates including a stale reviewing row, and empty claims were unchanged.' });
    });
  } finally {
    await Promise.allSettled([page.evaluate(() => window.__sharedConnectionHarness?.releaseGate()),
      secondPage.evaluate(() => window.__sharedConnectionHarness?.releaseGate())]);
    await writeFile(resolve(evidence, 'test-browser-observations-run-1.json'), `${JSON.stringify({
      caseResults, observations, browserVersion: context.browser()?.version(),
      completedCases: caseResults.length, expectedCases: 4, retry: testInfo.retry,
      boundaries: ['No native picker, external disk handle or permission-revocation scenario.',
        'A previously started old external write may finish; no rollback of those old bytes is asserted.',
        'No full product acceptance, built UI button path, real user data, cross-origin or other browser claim.'],
    }, null, 2)}\n`, { flag: 'wx' });
    await secondPage.close();
  }
});
