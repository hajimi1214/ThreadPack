import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { appendFileSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const evidenceRoot = path.dirname(fileURLToPath(import.meta.url));
const evidenceDir = mkdtempSync(path.join(evidenceRoot, 'run-'));
const logPath = path.join(evidenceDir, 'run.log');
const resultPath = path.join(evidenceDir, 'result.json');
const repoRoot = process.cwd();
const baseTime = Date.now();
const prefix = '[restore-restart]';
let outcome = 'FAIL';
let context;
let preview;
let profileDir;
let checkpoint;
let importedProjectId;

function log(message, details) {
  const line = `${new Date().toISOString()} ${prefix} ${message}${details === undefined ? '' : ` ${JSON.stringify(details)}`}`;
  console.log(line);
  appendFileSync(logPath, `${line}\n`);
}

function sha256(value) {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function legacyBackup() {
  const createdAt = 1_700_000_000_000;
  const content = `${JSON.stringify({ id: 'restart-message', role: 'user', content: 'Restart restoration preserves exactly one revision.' })}\n`;
  const fingerprint = sha256(content);
  const records = [
    {
      type: 'threadpack_project', version: 1, projectId: 'legacy-project-restart', createdAt,
      project: { name: 'Restart source', summary: 'Synthetic restart fixture.', importantNotes: '', createdAt, updatedAt: createdAt },
      sessionCount: 1, revisionCount: 1,
    },
    {
      type: 'session',
      data: {
        id: 'legacy-session-restart', sessionKey: 'source:generic:restart-legacy', title: 'Restart history',
        sourceName: 'restart-source.json', platform: 'generic', sourceId: 'restart-legacy',
        format: 'Messages JSON export', messageCount: 1, fingerprint, currentVersion: 1,
        createdAt, updatedAt: createdAt,
      },
    },
    {
      type: 'revision',
      data: {
        sessionId: 'legacy-session-restart', version: 1, fingerprint, content, title: 'Restart history',
        platform: 'generic', sourceId: 'restart-legacy', format: 'Messages JSON export', messageCount: 1,
        sourceName: 'restart-source.json', createdAt,
      },
    },
  ];
  return { records, contents: `${records.map(record => JSON.stringify(record)).join('\n')}\n` };
}

function expectedPrefixHash(records) {
  let chain = 'threadpack-project-backup-record-chain-v1';
  for (const record of records.slice(0, 2)) {
    const digest = sha256(JSON.stringify(record));
    chain = sha256(`${chain}\0${digest}`);
  }
  return chain;
}

async function availablePort() {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  assert(address && typeof address !== 'string');
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  return address.port;
}

async function waitForServer(url, child) {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`Vite preview exited early with code ${child.exitCode}.`);
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error(`Vite preview did not become ready at ${url}.`);
}

async function openProjectLibrary(page) {
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Local project library', exact: true });
  const firstSetup = dialog.locator('.project-first-setup');
  const projectRows = dialog.locator('.project-list-item');
  await dialog.locator('.project-first-setup, .project-list-item').first().waitFor({ state: 'visible' });
  if (await firstSetup.isVisible()) {
    await firstSetup.getByLabel('Project name', { exact: true }).fill('Restart baseline');
    await firstSetup.getByRole('button', { name: 'Create project', exact: true }).click();
    await projectRows.filter({ hasText: 'Restart baseline' }).waitFor({ state: 'visible' });
  }
  await dialog.getByRole('button', { name: 'Add fact', exact: true }).waitFor({ state: 'visible' });
  return dialog;
}

async function selectAndConfirmBackup(page, dialog, name, contents) {
  const chooser = page.waitForEvent('filechooser');
  await dialog.locator('.project-library-heading').getByRole('button', { name: 'Restore backup', exact: true }).click();
  await (await chooser).setFiles({ name, mimeType: 'application/x-ndjson', buffer: Buffer.from(contents) });
  const previewRegion = dialog.getByRole('region', { name: 'Review backup before restoring', exact: true });
  const restore = previewRegion.getByRole('button', { name: 'Restore as a separate project', exact: true });
  await restore.waitFor({ state: 'visible' });
  await restore.waitFor({ state: 'attached' });
  await restore.click();
  return previewRegion;
}

async function readRestoreStage(page) {
  return page.evaluate(async () => {
    const open = indexedDB.open('threadpack-project-library');
    const db = await new Promise((resolve, reject) => {
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const read = (storeName, operation) => new Promise((resolve, reject) => {
      const transaction = db.transaction([storeName], 'readonly');
      const request = operation(transaction.objectStore(storeName));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const projects = await read('projects', store => store.getAll());
      const stage = projects.find(project => typeof project.restoringSince === 'number');
      if (!stage) return undefined;
      const sessions = await read('sessions', store => store.index('projectId').getAllKeys(IDBKeyRange.only(stage.id)));
      const revisions = await read('revisions', store => store.index('projectId').getAllKeys(IDBKeyRange.only(stage.id)));
      return {
        project: stage,
        counts: { sessions: sessions.length, revisions: revisions.length },
      };
    } finally {
      db.close();
    }
  });
}

async function readCompletedProject(page, projectId) {
  return page.evaluate(async id => {
    const open = indexedDB.open('threadpack-project-library');
    const db = await new Promise((resolve, reject) => {
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const read = (storeName, operation) => new Promise((resolve, reject) => {
      const transaction = db.transaction([storeName], 'readonly');
      const request = operation(transaction.objectStore(storeName));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const [project, sessions, revisions] = await Promise.all([
        read('projects', store => store.get(id)),
        read('sessions', store => store.index('projectId').getAllKeys(IDBKeyRange.only(id))),
        read('revisions', store => store.index('projectId').getAllKeys(IDBKeyRange.only(id))),
      ]);
      return {
        project,
        counts: {
          sessions: sessions.length,
          revisions: revisions.length,
          migrations: project?.migrationHistory?.length ?? 0,
        },
      };
    } finally {
      db.close();
    }
  }, projectId);
}

async function setLanguage(page) {
  const language = page.getByLabel('Language / 语言', { exact: true });
  if (await language.count()) await language.selectOption({ label: 'English' });
}

async function main() {
  if (existsSync(logPath)) rmSync(logPath);
  const { records, contents } = legacyBackup();
  const backupPath = path.join(evidenceDir, 'synthetic-source.jsonl');
  writeFileSync(backupPath, contents, 'utf8');
  const prefixHash = expectedPrefixHash(records);
  const port = await availablePort();
  const appUrl = `http://127.0.0.1:${port}`;
  const previewScript = path.join(repoRoot, 'node_modules', 'vite', 'bin', 'vite.js');
  assert(existsSync(previewScript), `Missing Vite runtime at ${previewScript}.`);
  assert(existsSync(path.join(repoRoot, 'dist', 'index.html')), 'Candidate preview build is missing dist/index.html.');

  preview = spawn(process.execPath, [previewScript, 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
    cwd: repoRoot,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  preview.stdout.on('data', data => appendFileSync(logPath, `VITE stdout ${data.toString()}`));
  preview.stderr.on('data', data => appendFileSync(logPath, `VITE stderr ${data.toString()}`));
  await waitForServer(appUrl, preview);
  log('Candidate preview ready.', { appUrl, head: '0ff8deefa9dd745eaa5dff14d56aa23c83900beb' });

  profileDir = mkdtempSync(path.join(tmpdir(), 'threadpack-restore-restart-'));
  const resolvedTemp = path.resolve(tmpdir()) + path.sep;
  assert(path.resolve(profileDir).startsWith(resolvedTemp), 'Persistent profile escaped the isolated temp directory.');

  context = await chromium.launchPersistentContext(profileDir, {
    headless: true,
    serviceWorkers: 'block',
    viewport: { width: 1440, height: 1000 },
  });
  const firstBrowser = context.browser();
  assert(firstBrowser?.isConnected(), 'Initial Chromium process did not connect.');
  const firstPage = context.pages()[0] ?? await context.newPage();
  await firstPage.addInitScript(({ startedAt, fileName }) => {
    Date.now = () => startedAt;
    const originalStream = Blob.prototype.stream;
    let selectedStreamCount = 0;
    Blob.prototype.stream = function () {
      if (!(this instanceof File) || this.name !== fileName) return originalStream.call(this);
      selectedStreamCount++;
      if (selectedStreamCount !== 2) return originalStream.call(this);
      const source = this;
      let lines = [];
      let index = 0;
      const loaded = source.text().then(text => { lines = text.match(/[^\n]*\n|[^\n]+$/g) ?? []; });
      return new ReadableStream({
        async pull(controller) {
          await loaded;
          if (index === 2) {
            window.__restartCheckpointPause = true;
            await new Promise(() => {});
          }
          if (index >= lines.length) { controller.close(); return; }
          controller.enqueue(new TextEncoder().encode(lines[index++]));
        },
      });
    };
  }, { startedAt: baseTime, fileName: 'restart-source.jsonl' });
  await firstPage.goto(appUrl);
  await setLanguage(firstPage);
  const firstDialog = await openProjectLibrary(firstPage);
  await selectAndConfirmBackup(firstPage, firstDialog, 'restart-source.jsonl', contents);
  await firstPage.waitForFunction(() => window.__restartCheckpointPause === true, undefined, { timeout: 30_000 });
  checkpoint = await readRestoreStage(firstPage);
  assert(checkpoint, 'Interrupted import did not leave a committed IndexedDB checkpoint.');
  assert.equal(checkpoint.project.restoreCheckpointRecordCount, 2, 'Checkpoint must commit the header and session prefix.');
  assert.equal(checkpoint.project.restoreCheckpointChainHash, prefixHash, 'Committed checkpoint hash must match the exact synthetic backup prefix.');
  assert.deepEqual(checkpoint.counts, { sessions: 1, revisions: 0 }, 'Checkpoint should contain one session and no revision.');
  importedProjectId = checkpoint.project.id;
  log('Committed prefix checkpoint in IndexedDB.', {
    profileDir,
    checkpointRecordCount: checkpoint.project.restoreCheckpointRecordCount,
    checkpointChainHash: checkpoint.project.restoreCheckpointChainHash,
    counts: checkpoint.counts,
    stageId: importedProjectId,
  });

  await context.close();
  context = undefined;
  assert.equal(firstBrowser.isConnected(), false, 'First Chromium connection must be closed before relaunch.');
  log('Closed the first Chromium process and persistent context.');

  context = await chromium.launchPersistentContext(profileDir, {
    headless: true,
    serviceWorkers: 'block',
    viewport: { width: 1440, height: 1000 },
  });
  assert(context.browser()?.isConnected(), 'Restarted Chromium process did not connect.');
  const secondPage = context.pages()[0] ?? await context.newPage();
  await secondPage.addInitScript(resumeAt => { Date.now = () => resumeAt; }, baseTime + 3 * 60 * 1000);
  await secondPage.goto(appUrl);
  await setLanguage(secondPage);
  const persisted = await readRestoreStage(secondPage);
  assert(persisted, 'The saved restore checkpoint did not survive the Chromium restart.');
  assert.equal(persisted.project.id, importedProjectId, 'Restart must recover the same hidden staging project.');
  assert.equal(persisted.project.restoreCheckpointChainHash, prefixHash, 'Persisted prefix hash must remain unchanged across restart.');
  assert.deepEqual(persisted.counts, { sessions: 1, revisions: 0 }, 'Persisted staging rows must remain unchanged across restart.');
  log('Reopened the same profile and read the persisted checkpoint.', {
    stageId: persisted.project.id,
    checkpointRecordCount: persisted.project.restoreCheckpointRecordCount,
    checkpointChainHash: persisted.project.restoreCheckpointChainHash,
    counts: persisted.counts,
  });

  const secondDialog = await openProjectLibrary(secondPage);
  await selectAndConfirmBackup(secondPage, secondDialog, 'restart-source.jsonl', contents);
  const completion = secondDialog.locator('.project-backup-completion');
  await completion.waitFor({ state: 'visible', timeout: 60_000 });
  const statusText = (await completion.getByRole('status').textContent())?.trim();
  assert.equal(statusText, 'The interrupted restore resumed and completed.');
  const restoredRow = secondDialog.locator(`.project-list-item[data-project-id="${importedProjectId}"]`);
  await restoredRow.waitFor({ state: 'visible', timeout: 30_000 });
  assert.equal(await secondDialog.locator('.project-list-item').count(), 2, 'Exactly one new project should be published alongside the baseline.');
  const completed = await readCompletedProject(secondPage, importedProjectId);
  assert.deepEqual(completed.counts, { sessions: 1, revisions: 1, migrations: 1 }, 'Resumed backup must publish exactly one session, revision, and migration record.');
  assert.equal(completed.project.restoringSince, undefined, 'Completed project must no longer be marked as a restore stage.');
  log('Resume completed with exact record and project counts.', {
    statusText,
    projectCount: await secondDialog.locator('.project-list-item').count(),
    projectId: importedProjectId,
    counts: completed.counts,
  });
  outcome = 'PASS';
}

try {
  await main();
} catch (error) {
  const detail = error instanceof Error ? `${error.name}: ${error.message}\n${error.stack ?? ''}` : String(error);
  log('Scenario failed.', { detail });
  process.exitCode = 1;
} finally {
  try { await context?.close(); } catch (error) { log('Chromium cleanup reported an error.', { error: String(error) }); }
  if (preview && preview.exitCode === null) {
    preview.kill('SIGTERM');
    await Promise.race([
      new Promise(resolve => preview.once('exit', resolve)),
      new Promise(resolve => setTimeout(resolve, 5_000)),
    ]);
  }
  if (profileDir) {
    const resolvedTemp = path.resolve(tmpdir()) + path.sep;
    const resolvedProfile = path.resolve(profileDir);
    if (resolvedProfile.startsWith(resolvedTemp) && resolvedProfile !== path.resolve(tmpdir())) {
      rmSync(resolvedProfile, { recursive: true, force: true });
    }
  }
  const result = {
    status: outcome,
    head: '0ff8deefa9dd745eaa5dff14d56aa23c83900beb',
    scenario: 'Chromium persistent-profile restart and backup restore resume',
    checkpointRecordCount: checkpoint?.project.restoreCheckpointRecordCount ?? null,
    checkpointChainHash: checkpoint?.project.restoreCheckpointChainHash ?? null,
    stageId: importedProjectId ?? null,
  };
  writeFileSync(resultPath, `${JSON.stringify(result, null, 2)}\n`, 'utf8');
  log(`Final status: ${outcome}.`, result);
}
