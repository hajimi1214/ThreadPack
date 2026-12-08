import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { resolve } from 'node:path';
import { writeFile } from 'node:fs/promises';
import type { BackupSnapshotHarness } from '../../docs/release/evidence/ultimate-stage7/backup-snapshot-consistency-20261208/test-browser-harness';

const evidence = resolve('docs/release/evidence/ultimate-stage7/backup-snapshot-consistency-20261208');
const browserHarness = resolve(evidence, 'local-run-1/test-browser-harness.js');
type Snapshot = Awaited<ReturnType<BackupSnapshotHarness['readSnapshot']>>;

test.use({ serviceWorkers: 'block', screenshot: 'off', video: 'off', trace: 'off' });

async function openHarness(page: Page) {
  await page.route('**/__threadpack-backup-snapshot-test__', route => route.fulfill({
    status: 200, contentType: 'text/html',
    body: '<!doctype html><meta charset="utf-8"><title>Synthetic backup store test</title>',
  }));
  await page.goto('/__threadpack-backup-snapshot-test__');
  await page.addScriptTag({ path: browserHarness });
}

async function snapshot(page: Page, projectId: string): Promise<Snapshot> {
  return page.evaluate(id => window.__backupSnapshotHarness.readSnapshot(id), projectId);
}

test('manual backup retries a changed snapshot, restores consistent state, and stops after three changing attempts', async ({ context, page }, testInfo) => {
  test.setTimeout(75_000);
  const secondPage = await context.newPage();
  const caseResults: Array<{ caseId: string; status: 'passed'; detail: string }> = [];
  const observations: Record<string, unknown> = {
    scope: 'Test-only bundle of real source store in same-origin Chromium pages, with real IDB/OPFS and native WebCrypto.',
    runtimeBoundary: 'These business operations do not execute built Web UI button flows.',
    dataBoundary: 'Only allowlisted synthetic state projections and backup hashes leave the browser; no complete backup, database, recovery bundle or private key is written as evidence.',
    designCorrection: 'The actual revokeAcceptedProjectUpdate API yields fact revoked and update revoked; a rejected fact was not the runtime expectation.',
  };
  try {
    await Promise.all([openHarness(page), openHarness(secondPage)]);
    await test.step('A: revoke after facts capture, discard changed attempt, then preflight and restore the consistent backup', async () => {
      observations.activeCase = 'A';
      const fixture = await page.evaluate(() => window.__backupSnapshotHarness.acceptedFixture());
      expect(fixture.trustReady).toBe(true);
      expect(fixture.snapshot.facts).toEqual([expect.objectContaining({ id: fixture.factId, status: 'confirmed', hasSignedConfirmation: true })]);
      expect(fixture.snapshot.updates).toEqual([expect.objectContaining({ id: fixture.proposalId, status: 'accepted', acceptedFactId: fixture.factId })]);
      observations.A = { fixture };
      await page.evaluate(id => window.__backupSnapshotHarness.startExport(id, 'saved-revision', 1), fixture.projectId);
      expect(await page.evaluate(() => window.__backupSnapshotHarness.waitForPause(1)),
        'Pause the native revision digest after facts were captured and before updates are read.').toEqual({ entered: true, match: 1 });
      await secondPage.evaluate(({ projectId, proposalId }) =>
        window.__backupSnapshotHarness.store.revokeAcceptedProjectUpdate(projectId, proposalId), fixture);
      const revoked = await snapshot(secondPage, fixture.projectId);
      expect(revoked.project!.updatedAt).toBeGreaterThan(fixture.snapshot.project!.updatedAt);
      expect(revoked.facts).toEqual([expect.objectContaining({ id: fixture.factId, status: 'revoked', hasSignedRevocation: true })]);
      expect(revoked.updates).toEqual([expect.objectContaining({ id: fixture.proposalId, status: 'revoked', acceptedFactId: fixture.factId })]);
      await page.evaluate(() => window.__backupSnapshotHarness.releasePause(1));
      const completed = await page.evaluate(() => window.__backupSnapshotHarness.finishExport());
      expect(completed.outcome).toMatchObject({ ok: true, deliveredBlob: true });
      expect(completed.deliveredCount, 'Only the final verified attempt reaches the caller.').toBe(1);
      expect(completed.gate, 'The source revision must be reread on the second complete attempt.').toMatchObject({ mode: 'saved-revision', matches: 2, pauses: 1 });
      const backup = await page.evaluate(({ factId, proposalId }) =>
        window.__backupSnapshotHarness.inspectDeliveredBackup(factId, proposalId), fixture);
      expect(backup.projectUpdatedAt).toBe(revoked.project!.updatedAt);
      expect(backup.fact).toMatchObject({ id: fixture.factId, status: 'revoked' });
      expect(backup.update).toEqual({ id: fixture.proposalId, status: 'revoked', acceptedFactId: fixture.factId });
      expect(backup.manifest.type).toBe('manifest');
      expect(backup.manifest.recordCount).toBe(backup.actualRecordCountBeforeManifest);
      const checked = await page.evaluate(() => window.__backupSnapshotHarness.preflightAndRestoreDeliveredBackup());
      expect(checked.preflight.manifestVerified).toBe(true);
      expect(checked.preflight.sourceChainHash).toBe(backup.manifest.recordChainHash);
      expect(checked.preflight.recordCounts).toEqual(backup.manifest.recordCounts);
      expect(checked.restore.projectId).not.toBe(fixture.projectId);
      expect(checked.restore.alreadyImported).toBe(false);
      expect(checked.restore.snapshot.project?.restoring).toBe(false);
      expect(checked.restore.snapshot.facts).toEqual(revoked.facts);
      expect(checked.restore.snapshot.updates).toEqual(revoked.updates);
      expect(checked.restore.snapshot.counts).toEqual(revoked.counts);
      expect(checked.restore.projection).toEqual([expect.objectContaining({ id: fixture.factId, status: 'revoked', evidenceBindings: ['source_matched'] })]);
      expect(checked.restore.trust).toMatchObject({ trusted: false, readyForConfirmations: false, trustStatus: 'untrusted-import', issue: null });
      observations.A = { fixture, revoked, completed, backup, checked };
      caseResults.push({ caseId: 'A', status: 'passed',
        detail: 'Actual accepted proposal and signed fact revoked between captured facts and later reads; two attempts, one Blob, matching revoked pair and manifest, successful preflight and separate actual restore.' });
    });

    await test.step('B: three real edits invalidate three attempts and deliver no Blob', async () => {
      observations.activeCase = 'B';
      const fixture = await page.evaluate(() => window.__backupSnapshotHarness.churnFixture());
      observations.B = { fixture };
      await page.evaluate(id => window.__backupSnapshotHarness.startExport(id, 'header', 3), fixture.projectId);
      const mutations: Array<{ attempt: number; before: number; after: number }> = [];
      for (let attempt = 1; attempt <= 3; attempt++) {
        expect(await page.evaluate(value => window.__backupSnapshotHarness.waitForPause(value), attempt),
          `Attempt ${attempt} must reach its actual header digest before the real edit.`).toEqual({ entered: true, match: attempt });
        const before = await snapshot(secondPage, fixture.projectId);
        await secondPage.evaluate(({ id, ordinal }) => window.__backupSnapshotHarness.store.updateProject(id,
          { summary: `Synthetic edit during backup attempt ${ordinal}.` }), { id: fixture.projectId, ordinal: attempt });
        const after = await snapshot(secondPage, fixture.projectId);
        expect(after.project!.updatedAt).toBeGreaterThan(before.project!.updatedAt);
        mutations.push({ attempt, before: before.project!.updatedAt, after: after.project!.updatedAt });
        await page.evaluate(value => window.__backupSnapshotHarness.releasePause(value), attempt);
      }
      const completed = await page.evaluate(() => window.__backupSnapshotHarness.finishExport());
      expect(completed.outcome).toEqual({ ok: false, deliveredBlob: false,
        error: 'Project changed while creating the backup. Wait for editing to finish and retry.' });
      expect(completed.gate).toMatchObject({ mode: 'header', matches: 3, pauses: 3 });
      expect(completed.deliveredCount).toBe(0);
      expect(completed.privateBlobAvailable).toBe(false);
      const final = await snapshot(secondPage, fixture.projectId);
      expect(final.project?.summary).toBe('Synthetic edit during backup attempt 3.');
      observations.B = { fixture, mutations, completed, final };
      caseResults.push({ caseId: 'B', status: 'passed',
        detail: 'Actual updateProject writes advanced the project stamp in all three attempts; exactly three header digests, fixed concurrency rejection and no returned Blob.' });
    });
  } finally {
    await Promise.allSettled([page.evaluate(() => window.__backupSnapshotHarness?.cleanup()),
      secondPage.evaluate(() => window.__backupSnapshotHarness?.cleanup())]);
    await writeFile(resolve(evidence, 'test-browser-observations-run-1.json'), `${JSON.stringify({
      caseResults, observations, completedCases: caseResults.length, expectedCases: 2,
      browserVersion: context.browser()?.version(), retry: testInfo.retry,
      boundaries: ['Source-store bundle business runtime; no built UI button flow or full-product acceptance.',
        'Only native crypto is temporarily paused; no store API, IDB read/write result, project stamp or permission is mocked.',
        'No stable corruption, project deletion, restoration-in-progress, arbitrary crash, memory/RSS or external-client runtime claim.',
        'The two intermediate review writes execute during actual fixture creation but their individual stamp races are not separately gated.'],
    }, null, 2)}\n`, { flag: 'wx' });
    await secondPage.close();
  }
});
