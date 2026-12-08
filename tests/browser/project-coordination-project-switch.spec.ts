import { test, expect } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { armGate, createProject, installReadGates, openProjectLibrary, releaseGate, seedProject, waitForGate }
  from '../../docs/release/evidence/ultimate-stage8/project-coordination-project-switch-20261208/test-browser-harness';
import type { CoordinationPageWindow }
  from '../../docs/release/evidence/ultimate-stage8/project-coordination-project-switch-20261208/test-browser-harness';

test.use({ serviceWorkers: 'block' });

const projectAName = 'Synthetic coordination project A';
const projectBName = 'Synthetic coordination project B';

test('project coordination reads stay scoped during A→B→A selection, abort and retry', async ({ page }) => {
  test.setTimeout(120_000);
  const completedCases: string[] = [];
  const pageErrors: string[] = [];
  page.on('pageerror', error => { pageErrors.push(error.message); });
  await installReadGates(page);
  await page.goto('/');
  const dialog = await openProjectLibrary(page);
  const projectA = await createProject(dialog, projectAName);
  const projectB = await createProject(dialog, projectBName);

  await seedProject(page, projectA.id, {
    suffix: 'a1', client: 'synthetic-client-a1', topic: 'Synthetic A1 task',
    statement: 'Synthetic A1 claim fixture.',
    shared: { backup: 'synthetic-a1-shared.jsonl', inbox: 'synthetic-a1-inbox.jsonl' },
  });
  await seedProject(page, projectB.id, {
    suffix: 'b1', client: 'synthetic-client-b1', topic: 'Synthetic B1 task',
    statement: 'Synthetic B1 claim fixture.',
  });

  await projectA.project.click();
  await expect(dialog.locator('.project-shared-state').first()).toContainText('synthetic-a1-shared.jsonl');
  await expect(dialog.locator('.project-update-list').filter({ hasText: 'synthetic-client-a1' })).toContainText('Synthetic A1 claim fixture.');
  await projectB.project.click();
  await expect(dialog.locator('.project-update-list').filter({ hasText: 'synthetic-client-b1' })).toContainText('Synthetic B1 claim fixture.');

  completedCases.push('A and B render their own real stored synthetic task/claim fixtures');

  const staleAStatusGate = await armGate(page, 'shared', projectA.id);
  const staleAClaimsGate = await armGate(page, 'claims', projectA.id);
  await projectA.project.click();
  await waitForGate(page, staleAStatusGate);
  await waitForGate(page, staleAClaimsGate);

  const loadingBStatusGate = await armGate(page, 'shared', projectB.id);
  await page.evaluate(projectId => (window as CoordinationPageWindow).__coordinationSwitchTest?.failClaimsFor(projectId), projectB.id);
  await projectB.project.click();
  await waitForGate(page, loadingBStatusGate);
  await expect(dialog.getByTestId('project-task-claims-failed')).toBeVisible();
  await expect(dialog.getByTestId('project-shared-status-loading')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Connect inbox', exact: true })).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Connect live local state', exact: true })).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Reconnect and sync', exact: true })).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Disconnect shared file', exact: true })).toHaveCount(0);
  await expect(dialog).not.toContainText('synthetic-a1-shared.jsonl');
  await expect(dialog).not.toContainText('synthetic-a1-inbox.jsonl');
  await expect(dialog).not.toContainText('synthetic-client-a1');
  await expect(dialog).not.toContainText('Synthetic A1 claim fixture.');
  expect(await page.evaluate(projectId =>
    (window as CoordinationPageWindow).__coordinationSwitchTest?.abortCount(projectId) ?? 0, projectB.id)).toBeGreaterThan(0);

  completedCases.push('B unknown connection hides A files, inbox controls and claims while its real claim transaction aborts');

  await releaseGate(page, loadingBStatusGate);
  await expect(dialog.getByTestId('project-shared-status-loading')).toHaveCount(0);
  await expect(dialog.getByTestId('project-task-claims-failed')).toBeVisible();
  await page.evaluate(projectId => (window as CoordinationPageWindow).__coordinationSwitchTest?.allowClaimsFor(projectId), projectB.id);
  await dialog.getByTestId('project-task-claims-retry').click();
  await expect(dialog.locator('.project-update-list').filter({ hasText: 'synthetic-client-b1' })).toContainText('Synthetic B1 claim fixture.');

  completedCases.push('B retry replaces its explicit failure with only its own claim');

  await seedProject(page, projectA.id, {
    suffix: 'a2', client: 'synthetic-client-a2', topic: 'Synthetic A2 task',
    statement: 'Synthetic A2 claim fixture.',
    shared: { backup: 'synthetic-a2-shared.jsonl' },
  });
  await projectA.project.click();
  await expect(dialog.locator('.project-shared-state').first()).toContainText('synthetic-a2-shared.jsonl');
  await expect(dialog.locator('.project-update-list').filter({ hasText: 'synthetic-client-a2' })).toContainText('Synthetic A2 claim fixture.');

  // The old A1 reads complete after A2 is already selected and rendered.
  await releaseGate(page, staleAClaimsGate);
  await releaseGate(page, staleAStatusGate);
  await expect(dialog.getByTestId('project-task-claims-loading')).toHaveCount(0);
  await expect(dialog.locator('.project-shared-state').first()).toContainText('synthetic-a2-shared.jsonl');
  await expect(dialog).toContainText('synthetic-client-a2');
  await expect(dialog).toContainText('Synthetic A2 claim fixture.');
  await expect(dialog).not.toContainText('synthetic-a1-shared.jsonl');
  await expect(dialog).not.toContainText('synthetic-a1-inbox.jsonl');
  await expect(dialog).not.toContainText('synthetic-client-a1');
  await expect(dialog).not.toContainText('Synthetic A1 claim fixture.');
  completedCases.push('late A1 claim and connection callbacks do not overwrite A2 after A1→B→A2');
  const readObservations = await page.evaluate(({ gates, projectId }) => {
    const api = (window as CoordinationPageWindow).__coordinationSwitchTest;
    return { gates: gates.map(id => ({ id, ...api?.gateState(id) })), bClaimAbortCount: api?.abortCount(projectId) ?? 0 };
  }, { gates: [staleAStatusGate, staleAClaimsGate, loadingBStatusGate], projectId: projectB.id });
  expect(pageErrors).toEqual([]);
  await page.evaluate(() => (window as CoordinationPageWindow).__coordinationSwitchTest?.restore());
  await writeFile(new URL('../../docs/release/evidence/ultimate-stage8/project-coordination-project-switch-20261208/test-browser-observations-run-1.json', import.meta.url),
    JSON.stringify({ completedCases: completedCases.length, expectedCases: 4, caseResults: completedCases,
      ...readObservations, bUiRetryCount: 1, pageErrors,
      finalSyntheticFile: 'synthetic-a2-shared.jsonl', finalSyntheticClient: 'synthetic-client-a2',
      productUi: 'Production dist/index.html', fixture: 'Synthetic task and claim records in real IDB; real OPFS handles; no identity or trust authenticity assertion.' }, null, 2) + '\n', { flag: 'wx' });
});
