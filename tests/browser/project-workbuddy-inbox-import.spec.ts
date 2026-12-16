import { test, expect } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { issueMcpClient } from '../../cli/mcp-client-registry';
import { createTestMcpRegistryPath } from './helpers/mcp-client-registry';

test.use({ serviceWorkers: 'block' });

test('a WorkBuddy inbox file imports into a restored copy without changing the source project ID', async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await page.getByLabel('Import file', { exact: true }).setInputFiles({
    name: 'workbuddy-source.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ id: 'workbuddy-session', title: 'WorkBuddy source session', messages: [
      { id: 'workbuddy-message', role: 'user', content: 'Synthetic WorkBuddy quote: preserve isolated project updates.' },
    ] })),
  });
  await expect(page.locator('.messages-list')).toHaveAttribute('aria-busy', 'false');
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  const library = page.getByRole('dialog', { name: 'Local project library', exact: true });
  await library.getByLabel('Project name', { exact: true }).fill('WorkBuddy synthetic source project');
  await library.getByRole('button', { name: 'Create project', exact: true }).click();
  await library.getByRole('button', { name: /Save current conversation/ }).click();
  await expect(library.locator('.project-session-item')).toContainText('WorkBuddy source session');

  const backupDownload = page.waitForEvent('download');
  await library.getByRole('button', { name: 'Download backup', exact: true }).click();
  const backupPath = await (await backupDownload).path();
  expect(backupPath).toBeTruthy();
  const backupText = await readFile(backupPath!, 'utf8');
  const backupRecords = backupText.trim().split(/\r?\n/).map(line => JSON.parse(line) as Record<string, unknown>);
  const projectHeader = backupRecords.find(record => record.type === 'threadpack_project') as { projectId?: string } | undefined;
  const session = (backupRecords.find(record => record.type === 'session')?.data ?? {}) as { id?: string };
  const revision = (backupRecords.find(record => record.type === 'revision')?.data ?? {}) as { content?: string };
  const sourceMessage = revision.content?.split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line) as { id?: string })[0];
  expect(projectHeader?.projectId).toBeTruthy();
  expect(session.id).toBeTruthy();
  expect(sourceMessage?.id).toBeTruthy();

  const sourceBackupPath = testInfo.outputPath('workbuddy-source-project.jsonl');
  const inboxPath = testInfo.outputPath('workbuddy-updates.jsonl');
  const registryPath = await createTestMcpRegistryPath(testInfo, 'workbuddy-registry.json');
  await writeFile(sourceBackupPath, backupText, 'utf8');
  const credential = await issueMcpClient({
    registryPath,
    id: 'workbuddy-fixture',
    projectId: projectHeader!.projectId!,
    allowCandidateUpdates: true,
    allowTaskCoordination: false,
  });
  const rpc = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: {
    name: 'threadpack_project_submit_update',
    arguments: {
      idempotencyKey: 'workbuddy-fixture-candidate-1',
      sessionId: session.id,
      sessionVersion: 1,
      messageId: sourceMessage!.id!,
      category: 'open-question',
      topic: 'WorkBuddy inbox recovery',
      statement: 'Keep the imported WorkBuddy candidate pending for a human decision.',
      evidenceReference: 'Synthetic WorkBuddy source session',
      evidenceQuote: 'preserve isolated project updates',
    },
  } }) + '\n';
  const script = `import { runMcpServer } from ${JSON.stringify(new URL('../../cli/mcp-server.ts', import.meta.url).href)}; await runMcpServer(process.argv.slice(1), 'test');`;
  const submitted = spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script, '--',
    '--backup', sourceBackupPath, '--inbox', inboxPath, '--client-id', 'workbuddy-fixture',
    '--project-id', projectHeader!.projectId!, '--client-registry', registryPath,
    '--client-token-env', 'THREADPACK_WORKBUDDY_FIXTURE_TOKEN', '--allow-candidate-updates'], {
    cwd: resolve('.'), encoding: 'utf8', input: rpc, timeout: 30_000,
    env: { ...process.env, THREADPACK_WORKBUDDY_FIXTURE_TOKEN: credential.token },
  });
  expect(submitted.status, submitted.stderr).toBe(0);
  const rpcResponse = JSON.parse(submitted.stdout.trim()) as { error?: { code: number; message: string } };
  expect(rpcResponse.error, `${submitted.stdout}\n${submitted.stderr}`).toBeUndefined();
  expect((await readFile(inboxPath, 'utf8')).trim().split(/\r?\n/)).toHaveLength(1);

  const restoreChooser = page.waitForEvent('filechooser');
  await library.locator('.project-library-heading').getByRole('button', { name: 'Restore backup', exact: true }).click();
  await (await restoreChooser).setFiles({ name: 'workbuddy-source-project.jsonl', mimeType: 'application/x-ndjson', buffer: Buffer.from(backupText) });
  const restoreReview = library.getByRole('region', { name: 'Review backup before restoring', exact: true });
  await expect(restoreReview.getByRole('button', { name: 'Restore as a separate project', exact: true })).toBeEnabled();
  await restoreReview.getByRole('button', { name: 'Restore as a separate project', exact: true }).click();
  await expect(library.getByRole('status').filter({ hasText: 'The backup was restored and validated as a separate project.' })).toBeVisible();
  const restoredProjectId = await library.locator('.project-list-item[aria-pressed="true"]').getAttribute('data-project-id');
  expect(restoredProjectId).toBeTruthy();
  expect(restoredProjectId).not.toBe(projectHeader!.projectId);

  const chooser = page.waitForEvent('filechooser');
  await library.locator('.project-update-inbox button.button').filter({ hasText: 'Import inbox file' }).click();
  await (await chooser).setFiles({ name: 'workbuddy-updates.jsonl', mimeType: 'application/x-ndjson', buffer: await readFile(inboxPath) });
  const candidate = library.locator('.project-update-item').filter({ hasText: 'Keep the imported WorkBuddy candidate pending for a human decision.' });
  await expect(candidate).toBeVisible();
  await expect(candidate).toContainText('workbuddy-fixture');
  await expect(candidate.getByRole('button', { name: 'Accept as confirmed fact', exact: true })).toBeVisible();

  const originalEnvelope = JSON.parse(await readFile(inboxPath, 'utf8')) as {
    type: string;
    version: number;
    proposal: Record<string, unknown>;
  };
  const spoofedProposal = { ...originalEnvelope.proposal, projectId: 'unapproved-source-project' };
  const spoofedEnvelope = { ...originalEnvelope,
    fingerprint: createHash('sha256').update(JSON.stringify(spoofedProposal)).digest('hex'),
    proposal: spoofedProposal };
  const spoofedInboxPath = testInfo.outputPath('unapproved-workbuddy-updates.jsonl');
  await writeFile(spoofedInboxPath, `${JSON.stringify(spoofedEnvelope)}\n`, 'utf8');
  const spoofedChooser = page.waitForEvent('filechooser');
  await library.locator('.project-update-inbox button.button').filter({ hasText: 'Import inbox file' }).click();
  await (await spoofedChooser).setFiles(spoofedInboxPath);
  await expect(library.getByRole('alert')).toContainText('The update inbox candidate failed validation.');
  await expect(library.locator('.project-update-item').filter({ hasText: 'Keep the imported WorkBuddy candidate pending for a human decision.' })).toHaveCount(1);

  const retryChooser = page.waitForEvent('filechooser');
  await library.locator('.project-update-inbox button.button').filter({ hasText: 'Import inbox file' }).click();
  await (await retryChooser).setFiles({ name: 'workbuddy-updates.jsonl', mimeType: 'application/x-ndjson', buffer: await readFile(inboxPath) });
  await expect(library.locator('.project-update-item').filter({ hasText: 'Keep the imported WorkBuddy candidate pending for a human decision.' })).toHaveCount(1);
});
