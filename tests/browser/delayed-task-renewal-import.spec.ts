import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { issueMcpClient } from '../../cli/mcp-client-registry';
import { createTestMcpRegistryPath } from './helpers/mcp-client-registry';
import type { DelayedRenewalHarness } from '../../docs/release/evidence/ultimate-stage5/delayed-task-renewal-import-20261208/test-browser-harness';

const evidence = resolve('docs/release/evidence/ultimate-stage5/delayed-task-renewal-import-20261208');
type Fixture = Awaited<ReturnType<DelayedRenewalHarness['fixture']>>;
interface ToolResponse { error?: unknown; result?: { isError?: boolean; structuredContent?: Record<string, unknown> } }
test.use({ serviceWorkers: 'block', screenshot: 'off', video: 'off', trace: 'off' });
async function openHarness(page: Page) {
  await page.route('**/__threadpack-delayed-renewal-test__', route => route.fulfill({ status: 200,
    contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><title>Synthetic delayed renewal</title>' }));
  await page.goto('/__threadpack-delayed-renewal-test__');
  await page.addScriptTag({ path: resolve(evidence, 'local-run-1/test-browser-harness.js') });
}

test('delayed valid renewal history imports as expired while exact-expiry renewal rolls back its batch', async ({ page }, testInfo) => {
  test.setTimeout(75_000);
  const observations: Record<string, unknown> = {
    scope: 'Actual reused built CLI tools plus test-only source-store bundle, real Chromium IDB/OPFS/WebCrypto.',
    clock: 'Only browser Date.now advances after actual MCP tools generated the inbox. CLI event timestamps and hashes are not edited in A.',
    authenticationBoundary: 'Local configured test identity and history integrity do not authenticate the external event author.',
  };
  const cases: Array<{ caseId: string; status: 'passed' }> = [];
  const toolCalls: Array<Record<string, unknown>> = [];
  let fixture: Fixture;
  let inboxText = '';
  try {
    await openHarness(page);
    await test.step('A: real MCP claim, renew and result arrive after lease expiry and survive restore', async () => {
      observations.activeCase = 'A';
      fixture = await page.evaluate(() => window.__delayedRenewalHarness.fixture());
      const backupPath = resolve(evidence, 'local-run-1/synthetic-backup.jsonl');
      const inboxPath = resolve(evidence, 'local-run-1/synthetic-inbox.jsonl');
      await writeFile(backupPath, fixture.backupText, { flag: 'wx' });
      await writeFile(inboxPath, '', { flag: 'wx' });
      const registryPath = await createTestMcpRegistryPath(testInfo, 'synthetic-registry.json');
      const clientId = 'synthetic-delayed-renewal-client';
      const registration = await issueMcpClient({ registryPath, id: clientId, projectId: fixture.projectId,
        allowCandidateUpdates: true, allowTaskCoordination: true });
      function callTool(name: string, args: Record<string, unknown>) {
        const command = ['dist-cli/threadpack.mjs', 'mcp', '--backup', backupPath, '--inbox', inboxPath,
          '--client-id', clientId, '--project-id', fixture.projectId, '--client-registry', registryPath,
          '--client-token-env', 'THREADPACK_DELAYED_RENEWAL_SYNTHETIC_TOKEN', '--allow-candidate-updates', '--allow-task-coordination'];
        const input = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) + '\n';
        const result = spawnSync(process.execPath, command, { cwd: resolve('.'), encoding: 'utf8', input,
          windowsHide: true, timeout: 15_000,
          env: { ...process.env, THREADPACK_DELAYED_RENEWAL_SYNTHETIC_TOKEN: registration.token } });
        toolCalls.push({ name, exitCode: result.status, errorCode: result.error?.name ?? null,
          stdoutBytes: Buffer.byteLength(result.stdout ?? ''), stderrBytes: Buffer.byteLength(result.stderr ?? ''),
          stdoutSha256: createHash('sha256').update(result.stdout ?? '').digest('hex') });
        // Tokens and registry contents are never included in an assertion/log.
        expect(result.status, `${name} child exit; ${result.error?.name ?? 'no invocation error'}`).toBe(0);
        const response = JSON.parse(result.stdout.trim()) as ToolResponse;
        expect(response.error, `${name} JSON-RPC error`).toBeUndefined();
        expect(response.result?.isError, `${name} tool error`).not.toBe(true);
        return response.result?.structuredContent ?? {};
      }
      const claim = callTool('threadpack_project_claim_task', { action: 'claim', taskId: fixture.taskId,
        idempotencyKey: 'delayed-claim', leaseSeconds: 900 });
      expect(claim).toMatchObject({ status: 'recorded', clientIdentityVerified: false });
      const renewal = callTool('threadpack_project_claim_task', { action: 'renew', claimId: claim.claimId,
        idempotencyKey: 'delayed-renew', leaseSeconds: 900 });
      expect(renewal).toMatchObject({ status: 'recorded', clientIdentityVerified: false });
      const submitted = callTool('threadpack_project_submit_update', {
        idempotencyKey: 'delayed-result', sessionId: fixture.sessionId, sessionVersion: fixture.sessionVersion,
        messageId: 'lease-result-message', evidenceQuote: 'Synthetic task completion evidence recorded during a valid lease.',
        category: 'task', topic: 'Synthetic leased task', statement: 'Synthetic leased work completed.',
        taskState: 'done', taskId: fixture.taskId, claimId: claim.claimId,
      });
      expect(submitted.status).toBe('pending');
      inboxText = await readFile(inboxPath, 'utf8');
      const envelopes = inboxText.trimEnd().split('\n').map(line => JSON.parse(line) as {
        event?: { action: string; createdAt: number; expiresAt: number }; proposal?: { createdAt: number };
      });
      expect(envelopes).toHaveLength(3);
      const first = envelopes[0]!.event!; const next = envelopes[1]!.event!; const candidate = envelopes[2]!.proposal!;
      expect(first.action).toBe('claimed'); expect(next.action).toBe('renewed');
      expect(next.createdAt).toBeGreaterThan(first.createdAt);
      expect(next.createdAt).toBeLessThan(first.expiresAt);
      expect(candidate.createdAt).toBeGreaterThanOrEqual(next.createdAt);
      expect(candidate.createdAt).toBeLessThan(next.expiresAt);
      const observedAt = Math.max(first.expiresAt, next.expiresAt) + 1000;
      await page.evaluate(async ({ text, clock }) => {
        await window.__delayedRenewalHarness.writeInbox(text);
        window.__delayedRenewalHarness.observeAfter(clock);
      }, { text: inboxText, clock: observedAt });
      const before = await page.evaluate(id => window.__delayedRenewalHarness.snapshot(id), fixture.projectId);
      expect(before.claims).toEqual([]); expect(before.updates).toEqual([]); expect(before.cursor).toBe(0);
      expect(before.facts.every(fact => fact.expiresAt === null)).toBe(true);
      expect(await page.evaluate(id => window.__delayedRenewalHarness.import(id), fixture.projectId))
        .toEqual({ imported: 3, pending: 1, changed: true });
      const after = await page.evaluate(id => window.__delayedRenewalHarness.snapshot(id), fixture.projectId);
      expect(after.claims.map(event => event.action)).toEqual(['claimed', 'renewed']);
      expect(after.cursor).toBe(Buffer.byteLength(inboxText));
      expect(after.updates).toEqual([expect.objectContaining({ status: 'pending', taskState: 'done' })]);
      expect(after.facts).toEqual(before.facts);
      const current = await page.evaluate(id => window.__delayedRenewalHarness.claims(id), fixture.projectId);
      expect(current.filter(value => value.active)).toEqual([]);
      expect(current.find(value => value.action === 'renewed')?.state).toBe('expired');
      expect(current.find(value => value.action === 'claimed')?.state).toBe('superseded');
      expect(await page.evaluate(id => window.__delayedRenewalHarness.import(id), fixture.projectId))
        .toEqual({ imported: 0, pending: 1, changed: false });
      const roundTrip = await page.evaluate(id => window.__delayedRenewalHarness.exportAndRestore(id), fixture.projectId);
      expect(roundTrip.preflight.manifestVerified).toBe(true);
      expect(roundTrip.preflight.recordCounts).toMatchObject({ claim: 2, update: 1, memory: 1 });
      expect(roundTrip.restored.projectId).not.toBe(fixture.projectId);
      expect(roundTrip.restored.alreadyImported).toBe(false);
      expect(roundTrip.restored.snapshot.claims).toEqual(after.claims);
      expect(roundTrip.restored.snapshot.updates).toEqual(after.updates);
      expect(roundTrip.restored.claims.some(value => value.active)).toBe(false);
      expect(roundTrip.restored.claims.find(value => value.action === 'renewed')?.state).toBe('expired');
      observations.A = { projectId: fixture.projectId, observedAt, before, after, current, roundTrip,
        inboxBytes: Buffer.byteLength(inboxText), inboxSha256: createHash('sha256').update(inboxText).digest('hex'),
        leaseOrdering: { claimCreatedAt: first.createdAt, claimExpiresAt: first.expiresAt,
          renewCreatedAt: next.createdAt, renewExpiresAt: next.expiresAt, candidateCreatedAt: candidate.createdAt } };
      cases.push({ caseId: 'A', status: 'passed' });
    });
    await test.step('B: renewal exactly at prior expiry rejects its complete appended batch', async () => {
      observations.activeCase = 'B';
      const batch = await page.evaluate(({ id, text }) => window.__delayedRenewalHarness.boundaryBatch(id, text),
        { id: fixture!.projectId, text: inboxText });
      expect(batch.equality).toBe(true);
      expect(batch.claimCreatedAt).toBe(batch.previousExpiresAt);
      const before = await page.evaluate(id => window.__delayedRenewalHarness.snapshot(id), fixture!.projectId);
      expect(before.claims.some(event => event.id === batch.freshClaimEventId || event.claimId === batch.freshClaimId)).toBe(false);
      const error = await page.evaluate(async id => {
        try { await window.__delayedRenewalHarness.import(id); return ''; }
        catch (cause) { return cause instanceof Error ? cause.message : String(cause); }
      }, fixture!.projectId);
      expect(error).toBe('This task claim has expired. Claim the task again before renewing it.');
      const after = await page.evaluate(id => window.__delayedRenewalHarness.snapshot(id), fixture!.projectId);
      expect(after, 'Claim/update row hashes, cursor, task and project stamp must all remain unchanged.').toEqual(before);
      expect(after.claims.some(event => event.id === batch.freshClaimEventId || event.claimId === batch.freshClaimId)).toBe(false);
      expect(after.updates.some(update => update.id === batch.candidateId)).toBe(false);
      observations.B = { batch, before, after, error };
      cases.push({ caseId: 'B', status: 'passed' });
    });
  } finally {
    await page.evaluate(() => window.__delayedRenewalHarness?.cleanup()).catch(() => {});
    await writeFile(resolve(evidence, 'test-browser-observations-run-1.json'), JSON.stringify({
      cases, completedCases: cases.length, expectedCases: 2, observations, toolCalls,
      browserVersion: page.context().browser()?.version(), retry: testInfo.retry,
      boundaries: ['Built CLI is reused with recorded identity; no external real-client authentication claim.',
        'A uses actual CLI timestamps; B is a synthetic correctly hashed boundary envelope.',
        'Task fact has no expiration; independent entry expiry performs no fixture mutation.',
        'Source-store runtime, not built UI buttons or full-product acceptance.'],
    }, null, 2) + '\n', { flag: 'wx' });
  }
});
