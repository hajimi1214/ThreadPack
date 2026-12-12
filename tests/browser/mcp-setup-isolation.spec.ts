import { test, expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

test.use({ locale: 'en-US', serviceWorkers: 'block' });

interface ClipboardCall {
  text: string;
  resolve: () => void;
  reject: () => void;
}

type ClipboardWindow = Window & { mcpClipboardCalls: ClipboardCall[] };

async function installClipboard(page: Page, automatic = false) {
  await page.addInitScript((completeAutomatically: boolean) => {
    const state = window as unknown as ClipboardWindow;
    state.mcpClipboardCalls = [];
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: (text: string) => new Promise<void>((resolve, reject) => {
        state.mcpClipboardCalls.push({ text, resolve,
          reject: () => reject(new Error('SYNTHETIC_MCP_CLIPBOARD_ERROR')) });
        if (completeAutomatically) resolve();
      }),
    } });
  }, automatic);
}

async function openProjects(page: Page, navigate = true): Promise<Locator> {
  if (navigate) await page.goto('/');
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Local project library', exact: true });
  await expect(dialog.locator('.project-list')).toHaveAttribute('aria-busy', 'false');
  return dialog;
}

async function createProject(dialog: Locator, name: string): Promise<string> {
  await dialog.getByLabel('Project name', { exact: true }).first().fill(name);
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  await expect(dialog.locator('.project-detail-heading h3')).toHaveText(name);
  const id = await dialog.locator('.project-list-item[aria-pressed="true"]').getAttribute('data-project-id');
  expect(id).toBeTruthy();
  return id!;
}

async function openGuide(dialog: Locator): Promise<Locator> {
  const guide = dialog.locator('.mcp-setup-guide');
  await expect(guide).toHaveCount(1);
  if (!await guide.evaluate(element => (element as HTMLDetailsElement).open)) {
    await guide.locator(':scope > summary').click();
  }
  await expect(guide.getByLabel('Full shared backup path', { exact: true })).toBeVisible();
  return guide;
}

function copyButton(guide: Locator): Locator {
  return guide.locator('.mcp-setup-content > button');
}

async function settleCopy(page: Page, index: number, outcome: 'resolve' | 'reject') {
  await page.evaluate(({ selectedIndex, selectedOutcome }) => {
    const call = (window as unknown as ClipboardWindow).mcpClipboardCalls[selectedIndex];
    if (!call) throw new Error('The expected synthetic clipboard call was not recorded.');
    call[selectedOutcome]();
  }, { selectedIndex: index, selectedOutcome: outcome });
}

async function expectCopyCount(page: Page, count: number) {
  await expect.poll(() => page.evaluate(() => (window as unknown as ClipboardWindow).mcpClipboardCalls.length)).toBe(count);
}

async function expectDefaultGuide(guide: Locator) {
  await expect(guide.getByLabel('Full shared backup path', { exact: true })).toHaveValue('');
  await expect(guide.getByLabel('Optional update inbox path', { exact: true })).toHaveValue('');
  await expect(guide.getByLabel('Optional metadata-only connection log', { exact: true })).toHaveValue('');
  await expect(guide.getByLabel('ThreadPack CLI command', { exact: true })).toHaveValue('threadpack');
  await expect(guide.getByRole('combobox', { name: 'Client format', exact: true })).toHaveValue('codex');
  await expect(guide.getByLabel('Authenticate this local MCP client', { exact: true })).not.toBeChecked();
  await expect(guide.getByLabel('Allow candidate updates', { exact: true })).not.toBeChecked();
  await expect(guide.getByLabel('Allow task coordination', { exact: true })).not.toBeChecked();
  await expect(guide.getByRole('textbox', { name: 'Configuration snippet', exact: true })).toHaveValue('Enter the CLI command and full backup path to generate a snippet.');
  await expect(copyButton(guide)).toHaveText('Copy snippet');
  await expect(copyButton(guide)).toBeDisabled();
  await expect(guide.locator('.mcp-activity-result')).toHaveCount(0);
  await expect(guide.getByLabel('One-time client token', { exact: true })).toHaveCount(0);

  await guide.getByLabel('Authenticate this local MCP client', { exact: true }).check();
  await expect(guide.getByLabel('Registered client ID', { exact: true })).toHaveValue('');
  await expect(guide.getByLabel('Client registry path', { exact: true })).toHaveValue('');
  await expect(guide.getByLabel('Token environment variable', { exact: true })).toHaveValue('THREADPACK_CLIENT_TOKEN');
  await expect(guide.getByLabel('Embed the token in the generated client configuration', { exact: true })).toHaveCount(0);
  await expect(guide.getByLabel('One-time client token', { exact: true })).toHaveCount(0);
  await guide.getByLabel('Authenticate this local MCP client', { exact: true }).uncheck();
}

test('MCP registry explains when secure credential delivery is unavailable', async ({ page }) => {
  await page.addInitScript(() => {
    const state = window as unknown as Window & {
      threadpackHost?: {
        getManagementCapability: () => Promise<unknown>;
        listProjectClients: (projectId: string) => Promise<unknown>;
        revokeProjectClient: (projectId: string, clientHandle: string) => Promise<unknown>;
      };
    };
    state.threadpackHost = {
      getManagementCapability: async () => ({ status: 'available', nativeSecretDeliveryAvailable: false, runtimeValidated: false }),
      listProjectClients: async projectId => ({ status: 'selected', clients: [
        { maskedId: 'cl••••nt', projectId, clientHandle: 'A'.repeat(43),
          permissions: { readProject: true, candidateUpdates: false, taskCoordination: false },
          createdAt: 1_700_000_000_000, updatedAt: 1_700_000_000_000, revokedAt: null },
      ] }),
      revokeProjectClient: async () => ({ status: 'revoked', maskedId: 'cl••••nt', revokedAt: 1_800_000_000_000 }),
    };
  });

  const dialog = await openProjects(page);
  await createProject(dialog, 'MCP credential delivery capability project');
  const guide = await openGuide(dialog);
  await guide.getByRole('button', { name: 'Select registry', exact: true }).click();

  await expect(guide.locator('.mcp-project-client-registry').getByRole('status')
    .filter({ hasText: 'credential issuance and rotation are unavailable' })).toBeVisible();
  await expect(guide.locator('.mcp-registry-client')).toContainText('cl••••nt');
  await expect(guide.getByRole('button', { name: 'Issue credential', exact: true })).toHaveCount(0);
  await expect(guide.getByRole('button', { name: 'Rotate token', exact: true })).toHaveCount(0);
  await expect(guide.getByRole('button', { name: 'Revoke access', exact: true })).toBeVisible();
});

test('MCP registry retries a failed credential capability read', async ({ page }) => {
  await page.addInitScript(() => {
    const state = window as unknown as Window & {
      threadpackHost?: {
        getManagementCapability: () => Promise<unknown>;
        listProjectClients: (projectId: string) => Promise<unknown>;
      };
      mcpManagementCapabilityReads: number;
    };
    state.mcpManagementCapabilityReads = 0;
    state.threadpackHost = {
      getManagementCapability: async () => {
        state.mcpManagementCapabilityReads += 1;
        if (state.mcpManagementCapabilityReads === 1) throw new Error('synthetic management capability read failure');
        return { status: 'available', nativeSecretDeliveryAvailable: true, runtimeValidated: false };
      },
      listProjectClients: async () => ({ status: 'selected', clients: [] }),
    };
  });

  const dialog = await openProjects(page);
  await createProject(dialog, 'MCP capability retry project');
  const guide = await openGuide(dialog);
  const registry = guide.locator('.mcp-project-client-registry');
  const deliveryUnavailable = 'credential issuance and rotation are unavailable';
  const capabilityAlert = registry.getByRole('alert').filter({ hasText: deliveryUnavailable });
  await expect(capabilityAlert).toBeVisible();
  await expect(registry.getByRole('status').filter({ hasText: deliveryUnavailable })).toHaveCount(0);

  await guide.getByRole('button', { name: 'Select registry', exact: true }).click();
  await expect(registry.getByRole('status').filter({ hasText: 'No clients are registered' })).toBeVisible();
  await capabilityAlert.getByRole('button', { name: 'Retry loading', exact: true }).click();

  await expect(capabilityAlert).toHaveCount(0);
  await expect(guide.getByRole('button', { name: 'Issue credential', exact: true })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as Window & { mcpManagementCapabilityReads: number }).mcpManagementCapabilityReads))
    .toBe(2);
});

test('MCP registry keeps the revoked row visible and invalidates all handles from its old revision', async ({ page }) => {
  await page.addInitScript(() => {
    const state = window as unknown as Window & {
      threadpackHost?: {
        getManagementCapability: () => Promise<unknown>;
        listProjectClients: (projectId: string) => Promise<unknown>;
        revokeProjectClient: (projectId: string, clientHandle: string) => Promise<unknown>;
      };
      mcpRevokedHandles: string[];
    };
    state.mcpRevokedHandles = [];
    state.threadpackHost = {
      getManagementCapability: async () => ({ status: 'available', nativeSecretDeliveryAvailable: true, runtimeValidated: false }),
      listProjectClients: async (projectId: string) => ({ status: 'selected', clients: [
        { maskedId: 'co••••ex', projectId, clientHandle: 'A'.repeat(43),
          permissions: { readProject: true, candidateUpdates: false, taskCoordination: false },
          createdAt: 1_700_000_000_000, updatedAt: 1_700_000_000_000, revokedAt: null },
        { maskedId: 'an••••on', projectId, clientHandle: 'B'.repeat(43),
          permissions: { readProject: true, candidateUpdates: true, taskCoordination: false },
          createdAt: 1_700_000_000_000, updatedAt: 1_700_000_000_000, revokedAt: null },
      ] }),
      revokeProjectClient: async (_projectId: string, clientHandle: string) => {
        state.mcpRevokedHandles.push(clientHandle);
        return { status: 'revoked', maskedId: 'co••••ex', revokedAt: 1_800_000_000_000 };
      },
    };
  });

  const dialog = await openProjects(page);
  await createProject(dialog, 'MCP registry revocation project');
  const guide = await openGuide(dialog);
  await guide.getByRole('button', { name: 'Select registry', exact: true }).click();
  const revokedRow = guide.locator('.mcp-registry-client').filter({ hasText: 'co••••ex' });
  const activeRow = guide.locator('.mcp-registry-client').filter({ hasText: 'an••••on' });
  await expect(revokedRow.locator('.mcp-registry-status')).toHaveText('Active');
  await expect(guide.getByRole('button', { name: 'Revoke access', exact: true })).toHaveCount(2);
  await expect(guide.locator('.mcp-registry-revoke-warning'))
    .toContainText('does not stop the third-party client process');
  await expect(guide.locator('.mcp-registry-revoke-warning'))
    .toContainText('delete its locally stored token');
  await expect(guide.locator('.mcp-registry-revoke-warning'))
    .toContainText('issue a new credential');

  await revokedRow.getByRole('button', { name: 'Revoke access', exact: true }).click();

  const revokeSuccess = guide.getByRole('status').filter({ hasText: 'ThreadPack authorization was revoked' });
  await expect(revokeSuccess).toContainText('client process may still be running');
  await expect(revokeSuccess).toContainText('locally stored token remains');
  await expect(revokeSuccess).toContainText('issue a new credential');
  await expect(revokedRow.locator('.mcp-registry-status')).toHaveText('Revoked');
  await expect(revokedRow.getByText('Revoked at', { exact: true })).toBeVisible();
  await expect(activeRow.locator('.mcp-registry-status')).toHaveText('Active');
  await expect(guide.getByRole('button', { name: 'Rotate token', exact: true })).toHaveCount(0);
  await expect(guide.getByRole('button', { name: 'Revoke access', exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as Window & { mcpRevokedHandles: string[] }).mcpRevokedHandles))
    .toEqual(['A'.repeat(43)]);
});

test('MCP registry refresh clears resolved credential and revocation errors', async ({ page }) => {
  await page.addInitScript(() => {
    const state = window as unknown as Window & {
      threadpackHost?: {
        getManagementCapability: () => Promise<unknown>;
        listProjectClients: (projectId: string) => Promise<unknown>;
        issueProjectClient: () => Promise<unknown>;
        revokeProjectClient: () => Promise<unknown>;
      };
    };
    let failFirstRegistryRead = true;
    state.threadpackHost = {
      getManagementCapability: async () => ({ status: 'available', nativeSecretDeliveryAvailable: true, runtimeValidated: false }),
      listProjectClients: async projectId => {
        if (failFirstRegistryRead) {
          failFirstRegistryRead = false;
          throw new Error('synthetic registry read failure');
        }
        return { status: 'selected', clients: [{
          maskedId: 'cl••••nt', projectId, clientHandle: 'A'.repeat(43),
          permissions: { readProject: true, candidateUpdates: false, taskCoordination: false },
          createdAt: 1_700_000_000_000, updatedAt: 1_700_000_000_000, revokedAt: null,
        }] };
      },
      issueProjectClient: async () => { throw new Error('synthetic issue failure'); },
      revokeProjectClient: async () => { throw new Error('synthetic revoke failure'); },
    };
  });

  const dialog = await openProjects(page);
  await createProject(dialog, 'MCP registry retry feedback project');
  const guide = await openGuide(dialog);
  await guide.getByRole('button', { name: 'Select registry', exact: true }).click();
  await expect(guide.getByRole('alert').filter({ hasText: 'Could not read this registry' })).toBeVisible();
  await guide.getByRole('button', { name: 'Select registry again', exact: true }).click();
  await expect(guide.locator('.mcp-registry-client')).toBeVisible();

  await guide.getByLabel('New client ID', { exact: true }).fill('retry-client');
  await guide.getByRole('button', { name: 'Issue credential', exact: true }).click();
  await expect(guide.getByRole('alert').filter({ hasText: 'credential action could not be completed safely' })).toBeVisible();
  await guide.getByRole('button', { name: 'Select registry again', exact: true }).click();
  await expect(guide.getByRole('alert').filter({ hasText: 'credential action could not be completed safely' })).toHaveCount(0);

  const client = guide.locator('.mcp-registry-client').filter({ hasText: 'cl••••nt' });
  await client.getByRole('button', { name: 'Revoke access', exact: true }).click();
  await expect(guide.getByRole('alert').filter({ hasText: 'Could not revoke access safely' })).toBeVisible();
  await guide.getByRole('button', { name: 'Select registry again', exact: true }).click();
  await expect(guide.getByRole('alert').filter({ hasText: 'Could not revoke access safely' })).toHaveCount(0);
  await expect(client).toBeVisible();
});

test('MCP unknown credential outcome can be recovered by rereading the registry without retrying issue', async ({ page }) => {
  await page.addInitScript(() => {
    const state = window as unknown as Window & {
      threadpackHost?: {
        getManagementCapability: () => Promise<unknown>;
        listProjectClients: (projectId: string) => Promise<unknown>;
        issueProjectClient: (projectId: string, clientId: string, candidateUpdates: boolean, taskCoordination: boolean) => Promise<unknown>;
      };
      mcpUnknownIssueCalls: number;
      mcpUnknownRegistryReads: number;
    };
    state.mcpUnknownIssueCalls = 0;
    state.mcpUnknownRegistryReads = 0;
    state.threadpackHost = {
      getManagementCapability: async () => ({ status: 'available', nativeSecretDeliveryAvailable: true, runtimeValidated: false }),
      listProjectClients: async projectId => {
        state.mcpUnknownRegistryReads += 1;
        return { status: 'selected', clients: [{
          maskedId: 'cl••••nt', projectId, clientHandle: 'A'.repeat(43),
          permissions: { readProject: true, candidateUpdates: false, taskCoordination: false },
          createdAt: 1_700_000_000_000, updatedAt: 1_700_000_000_000, revokedAt: null,
        }] };
      },
      issueProjectClient: async () => {
        state.mcpUnknownIssueCalls += 1;
        return { status: 'OUTCOME_UNKNOWN' };
      },
    };
  });

  const dialog = await openProjects(page);
  await createProject(dialog, 'MCP unknown credential outcome project');
  const guide = await openGuide(dialog);
  await guide.getByRole('button', { name: 'Select registry', exact: true }).click();
  await guide.getByLabel('New client ID', { exact: true }).fill('recovery-client');
  await guide.getByRole('button', { name: 'Issue credential', exact: true }).click();

  const unknownOutcome = guide.getByRole('alert').filter({ hasText: 'one-time display could not be confirmed' });
  await expect(unknownOutcome).toBeVisible();
  const readAgain = guide.getByRole('button', { name: 'Select registry again', exact: true });
  await expect(readAgain).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as Window & { mcpUnknownIssueCalls: number }).mcpUnknownIssueCalls)).toBe(1);

  await readAgain.click();

  await expect(unknownOutcome).toHaveCount(0);
  await expect(guide.getByRole('status')).toContainText('A one-time token cannot be recovered');
  await expect(guide.locator('.mcp-registry-client').filter({ hasText: 'cl••••nt' })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as Window & { mcpUnknownRegistryReads: number }).mcpUnknownRegistryReads)).toBe(2);
  expect(await page.evaluate(() => (window as unknown as Window & { mcpUnknownIssueCalls: number }).mcpUnknownIssueCalls)).toBe(1);
});

test('MCP issue and rotation preserve returned rows and hide stale lifecycle actions', async ({ page }) => {
  await page.addInitScript(() => {
    const state = window as unknown as Window & {
      threadpackHost?: {
        getManagementCapability: () => Promise<unknown>;
        listProjectClients: (projectId: string) => Promise<unknown>;
        issueProjectClient: (projectId: string, clientId: string, candidateUpdates: boolean, taskCoordination: boolean) => Promise<unknown>;
        rotateProjectClient: (projectId: string, clientHandle: string) => Promise<unknown>;
        updateProjectClientPermissions: (projectId: string, clientHandle: string, candidateUpdates: boolean, taskCoordination: boolean) => Promise<unknown>;
        revokeProjectClient: (projectId: string, clientHandle: string) => Promise<unknown>;
      };
      mcpManagedActions: Array<{ operation: 'issue' | 'rotate' | 'revoke'; clientHandle?: string }>;
      mcpRegistryListCalls: number;
      releaseMcpIssue?: () => void;
    };
    const summary = (projectId: string, maskedId: string, clientHandle: string, updatedAt: number) => ({
      maskedId, projectId, clientHandle,
      permissions: { readProject: true, candidateUpdates: false, taskCoordination: false },
      createdAt: 1_700_000_000_000, updatedAt, revokedAt: null,
    });
    state.mcpManagedActions = [];
    state.mcpRegistryListCalls = 0;
    state.threadpackHost = {
      getManagementCapability: async () => ({ status: 'available', nativeSecretDeliveryAvailable: true, runtimeValidated: false }),
      listProjectClients: async projectId => {
        state.mcpRegistryListCalls += 1;
        return { status: 'selected', clients: [
          summary(projectId, 'co••••ex', 'A'.repeat(43), 1_700_000_000_000),
          summary(projectId, 'an••••on', 'B'.repeat(43), 1_700_000_000_000),
        ] };
      },
      issueProjectClient: async (projectId, clientId, candidateUpdates, taskCoordination) => {
        state.mcpManagedActions.push({ operation: 'issue' });
        if (clientId !== 'new-client' || candidateUpdates || taskCoordination) throw new Error('Unexpected issue request');
        await new Promise<void>(resolve => { state.releaseMcpIssue = resolve; });
        return { status: 'issued', client: summary(projectId, 'ne••••nt', 'C'.repeat(43), 1_800_000_000_000) };
      },
      rotateProjectClient: async (projectId, clientHandle) => {
        state.mcpManagedActions.push({ operation: 'rotate', clientHandle });
        if (clientHandle === 'C'.repeat(43)) {
          return { status: 'rotated', client: summary(projectId, 'ne••••nt', 'D'.repeat(43), 1_900_000_000_000) };
        }
        return { status: 'rotated', client: summary(projectId, 'ne••••nt', 'E'.repeat(43), 1_900_000_000_000) };
      },
      updateProjectClientPermissions: async (projectId, clientHandle, candidateUpdates, taskCoordination) => ({
        status: 'updated',
        client: { ...summary(projectId, 'co••••ex', clientHandle, 1_800_000_000_000), permissions: {
          readProject: true, candidateUpdates, taskCoordination,
        } },
      }),
      revokeProjectClient: async (_projectId, clientHandle) => {
        state.mcpManagedActions.push({ operation: 'revoke', clientHandle });
        return { status: 'revoked', maskedId: 'ne••••nt', revokedAt: 2_000_000_000_000 };
      },
    };
  });

  const dialog = await openProjects(page);
  await createProject(dialog, 'MCP registry lifecycle project');
  const guide = await openGuide(dialog);
  await guide.getByRole('button', { name: 'Select registry', exact: true }).click();
  const oldRows = ['co••••ex', 'an••••on'].map(maskedId =>
    guide.locator('.mcp-registry-client').filter({ hasText: maskedId }));
  await expect(guide.locator('.mcp-registry-client')).toHaveCount(2);

  await guide.getByLabel('New client ID', { exact: true }).fill('new-client');
  await oldRows[0].getByRole('button', { name: 'Edit permissions', exact: true }).click();
  await expect(guide.getByRole('button', { name: 'Select registry', exact: true })).toBeDisabled();
  await expect(guide.getByRole('button', { name: 'Issue credential', exact: true })).toBeDisabled();
  await expect(oldRows[1].getByRole('button', { name: 'Rotate token', exact: true })).toBeDisabled();
  await expect(oldRows[1].getByRole('button', { name: 'Revoke access', exact: true })).toBeDisabled();
  await oldRows[0].getByLabel('Candidate updates', { exact: true }).check();
  await expect(oldRows[0].getByRole('button', { name: 'Save permissions', exact: true })).toBeEnabled();
  await expect(oldRows[0].getByRole('button', { name: 'Cancel', exact: true })).toBeEnabled();
  await oldRows[0].getByRole('button', { name: 'Cancel', exact: true }).click();

  await guide.getByRole('button', { name: 'Issue credential', exact: true }).click();
  const selectRegistry = guide.getByRole('button', { name: 'Select registry', exact: true });
  await expect.poll(async () => page.evaluate(() => (window as unknown as Window & {
    mcpManagedActions: Array<{ operation: string }>;
  }).mcpManagedActions.length)).toBe(1);
  await expect(selectRegistry).toBeDisabled();
  await selectRegistry.evaluate(button => (button as HTMLButtonElement).click());
  expect(await page.evaluate(() => (window as unknown as Window & { mcpRegistryListCalls: number }).mcpRegistryListCalls)).toBe(1);
  await page.evaluate(() => (window as unknown as Window & { releaseMcpIssue?: () => void }).releaseMcpIssue?.());

  const issuedRow = guide.locator('.mcp-registry-client').filter({ hasText: 'ne••••nt' });
  await expect(guide.locator('.mcp-registry-client')).toHaveCount(3);
  await expect(issuedRow.locator('.mcp-registry-status')).toHaveText('Active');
  for (const row of oldRows) {
    await expect(row).toBeVisible();
    await expect(row.locator('button')).toHaveCount(0);
  }
  await expect(issuedRow.getByRole('button', { name: 'Rotate token', exact: true })).toBeVisible();
  await expect(issuedRow.getByRole('button', { name: 'Revoke access', exact: true })).toBeVisible();

  await issuedRow.getByRole('button', { name: 'Rotate token', exact: true }).click();

  const rotatedRow = guide.locator('.mcp-registry-client').filter({ hasText: 'ne••••nt' });
  await expect(guide.locator('.mcp-registry-client')).toHaveCount(3);
  await expect(rotatedRow).toHaveCount(1);
  await expect(rotatedRow.getByText('Updated', { exact: true }).locator('..').locator('dd'))
    .toHaveText(new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(1_900_000_000_000)));
  for (const row of oldRows) {
    await expect(row).toBeVisible();
    await expect(row.locator('button')).toHaveCount(0);
  }
  await expect(rotatedRow.getByRole('button', { name: 'Rotate token', exact: true })).toBeVisible();
  await expect(rotatedRow.getByRole('button', { name: 'Revoke access', exact: true })).toBeVisible();
  await rotatedRow.getByRole('button', { name: 'Rotate token', exact: true }).click();
  await expect(guide.locator('.mcp-registry-client')).toHaveCount(3);
  await expect(rotatedRow).toHaveCount(1);
  for (const row of oldRows) {
    await expect(row).toBeVisible();
    await expect(row.locator('button')).toHaveCount(0);
  }

  const managedActions = await page.evaluate(() => (window as unknown as Window & {
    mcpManagedActions: Array<{ operation: 'issue' | 'rotate' | 'revoke'; clientHandle?: string }>;
  }).mcpManagedActions);
  expect(managedActions).toEqual([
    { operation: 'issue' },
    { operation: 'rotate', clientHandle: 'C'.repeat(43) },
    { operation: 'rotate', clientHandle: 'D'.repeat(43) },
  ]);
  expect(managedActions.slice(1).every(action => action.clientHandle?.length === 43)).toBe(true);
});

test('MCP setup clears paths, identity, credentials, permissions and copy feedback across project A to B to A', async ({ page }) => {
  await installClipboard(page, true);
  const dialog = await openProjects(page);
  const projectA = await createProject(dialog, 'MCP isolation project A');
  let guide = await openGuide(dialog);
  await guide.getByRole('combobox', { name: 'Client format', exact: true }).selectOption('workbuddy');
  await guide.getByLabel('ThreadPack CLI command', { exact: true }).fill('C:\\Synthetic MCP A\\threadpack.cmd');
  await guide.getByLabel('Full shared backup path', { exact: true }).fill('C:\\Synthetic MCP A\\backup.jsonl');
  await guide.getByLabel('Optional update inbox path', { exact: true }).fill('C:\\Synthetic MCP A\\inbox.jsonl');
  await guide.getByLabel('Optional metadata-only connection log', { exact: true }).fill('C:\\Synthetic MCP A\\connection.jsonl');
  await guide.getByLabel('Authenticate this local MCP client', { exact: true }).check();
  await guide.getByLabel('Registered client ID', { exact: true }).fill('synthetic-client-a');
  await guide.getByLabel('Client registry path', { exact: true }).fill('C:\\Synthetic MCP A\\registry.json');
  await guide.getByLabel('Token environment variable', { exact: true }).fill('THREADPACK_SYNTHETIC_A');
  await guide.getByLabel('Allow candidate updates', { exact: true }).check();
  await guide.getByLabel('Allow task coordination', { exact: true }).check();
  const log = JSON.stringify({ format: 'threadpack_mcp_connection_log', version: 1,
    event: 'tool_call', timestamp: '2001-01-01T00:00:02.000Z' }) + '\n';
  await guide.getByLabel('Select a metadata log file', { exact: true }).setInputFiles({
    name: 'synthetic-project-a-log.jsonl', mimeType: 'application/x-ndjson', buffer: Buffer.from(log),
  });
  await expect(guide.locator('.mcp-activity-result')).toContainText('Tool call observed');
  const clearLog = guide.getByRole('button', { name: 'Clear displayed log', exact: true });
  await expect(clearLog).toBeVisible();
  await clearLog.click();
  await expect(guide.locator('.mcp-activity-result')).toHaveCount(0);
  await expect(clearLog).toHaveCount(0);
  await expect(guide.getByLabel('Select a metadata log file', { exact: true })).toBeFocused();
  await guide.getByLabel('Select a metadata log file', { exact: true }).setInputFiles({
    name: 'synthetic-project-a-log.jsonl', mimeType: 'application/x-ndjson', buffer: Buffer.from(log),
  });
  await expect(guide.locator('.mcp-activity-result')).toContainText('Tool call observed');
  const configurationA = await guide.getByRole('textbox', { name: 'Configuration snippet', exact: true }).inputValue();
  expect(JSON.parse(configurationA).mcpServers.threadpack.args).toContain(projectA);
  await copyButton(guide).click();
  await expect(copyButton(guide)).toHaveText('Copied');
  expect(await page.evaluate(() => (window as unknown as ClipboardWindow).mcpClipboardCalls[0]!.text)).toBe(configurationA);

  await createProject(dialog, 'MCP isolation project B');
  guide = await openGuide(dialog);
  await expectDefaultGuide(guide);
  await guide.getByLabel('Full shared backup path', { exact: true }).fill('C:\\Synthetic MCP B\\backup.jsonl');
  await copyButton(guide).click();
  await expect(copyButton(guide)).toHaveText('Copied');

  await dialog.locator(`.project-list-item[data-project-id="${projectA}"]`).click();
  await expect(dialog.locator('.project-detail-heading h3')).toHaveText('MCP isolation project A');
  guide = await openGuide(dialog);
  await expectDefaultGuide(guide);
});

test('MCP activity summary copies only sanitized activity details', async ({ page }) => {
  await installClipboard(page, true);
  const dialog = await openProjects(page);
  await createProject(dialog, 'MCP sanitized summary copy project');
  const guide = await openGuide(dialog);
  const timestamp = '2001-01-01T00:00:02.000Z';
  const log = JSON.stringify({
    format: 'threadpack_mcp_connection_log', version: 1, event: 'tool_call', timestamp,
    clientName: 'PRIVATE_CLIENT_MARKER', toolName: 'PRIVATE_TOOL_MARKER',
    payload: 'PRIVATE_PAYLOAD_MARKER', localPath: 'PRIVATE_PATH_MARKER',
  }) + '\n';

  await guide.getByLabel('Select a metadata log file', { exact: true }).setInputFiles({
    name: 'PRIVATE_FILENAME_MARKER.jsonl', mimeType: 'application/x-ndjson', buffer: Buffer.from(log),
  });
  const copySummary = guide.getByRole('button', { name: 'Copy sanitized activity summary', exact: true });
  await expect(copySummary).toBeEnabled();
  await copySummary.click();
  await expect(guide.locator('.mcp-activity-result')).toContainText('Sanitized activity summary copied to the clipboard.');
  await expectCopyCount(page, 1);

  const copiedText = await page.evaluate(() => (window as unknown as ClipboardWindow).mcpClipboardCalls[0]!.text);
  expect(JSON.parse(copiedText)).toEqual({
    format: 'threadpack_mcp_activity_summary', version: 1,
    activity: { state: 'activity', event: 'tool_call', timestamp },
    eventCounts: {
      server_started: 0, client_initialize_received: 0, client_initialized: 0,
      rpc_request: 0, tool_call: 1, server_stopped: 0,
    },
    recentEvents: [{ event: 'tool_call', timestamp }], hasEarlierEvents: false,
  });
  for (const privateValue of [
    'PRIVATE_CLIENT_MARKER', 'PRIVATE_TOOL_MARKER', 'PRIVATE_PAYLOAD_MARKER',
    'PRIVATE_PATH_MARKER', 'PRIVATE_FILENAME_MARKER',
  ]) expect(copiedText).not.toContain(privateValue);
});

test('MCP activity can reselect the same log file to read appended events', async ({ page }) => {
  const dialog = await openProjects(page);
  await createProject(dialog, 'MCP connection log refresh project');
  const guide = await openGuide(dialog);
  const input = guide.getByLabel('Select a metadata log file', { exact: true });
  const filename = 'synthetic-connection-log.jsonl';
  const record = (event: string, timestamp: string) => `${JSON.stringify({
    format: 'threadpack_mcp_connection_log', version: 1, event, timestamp,
  })}\n`;

  await input.setInputFiles({
    name: filename, mimeType: 'application/x-ndjson',
    buffer: Buffer.from(record('tool_call', '2001-01-01T00:00:01.000Z')),
  });
  await expect(guide.locator('.mcp-activity-result')).toContainText('Tool call observed');

  const refreshInput = guide.getByLabel('Select the file again to read updated events', { exact: true });
  await expect(refreshInput).toHaveAttribute('type', 'file');
  const chooserPromise = page.waitForEvent('filechooser');
  await refreshInput.locator('..').click();
  const chooser = await chooserPromise;
  await chooser.setFiles({
    name: filename, mimeType: 'application/x-ndjson',
    buffer: Buffer.from(record('tool_call', '2001-01-01T00:00:01.000Z')
      + record('client_initialize_received', '2001-01-01T00:00:02.000Z')),
  });

  await expect(guide.locator('.mcp-activity-result')).toContainText('Client initialization request observed');
  const counts = guide.locator('.mcp-activity-counts > div');
  await expect(counts.nth(1)).toContainText('Client initialization request observed1');
  await expect(counts.nth(4)).toContainText('Tool call observed1');
});

test('MCP copy ignores old resolve and reject after configuration changes and project switches', async ({ page }) => {
  await installClipboard(page);
  const dialog = await openProjects(page);
  await createProject(dialog, 'MCP copy starting project');
  let guide = await openGuide(dialog);
  let callCount = 0;
  for (const context of ['configuration', 'project'] as const) {
    for (const outcome of ['resolve', 'reject'] as const) {
      await test.step(`${context} change ignores the older ${outcome}`, async () => {
        await guide.getByLabel('Full shared backup path', { exact: true }).fill(`C:\\Synthetic MCP\\old-${callCount}.jsonl`);
        const oldIndex = callCount++;
        await copyButton(guide).evaluate(element => { (element as HTMLButtonElement).click(); (element as HTMLButtonElement).click(); });
        await expectCopyCount(page, callCount);
        await expect(copyButton(guide)).toHaveAttribute('data-state', 'pending');
        await expect(copyButton(guide)).toHaveAttribute('aria-busy', 'true');
        await expect(copyButton(guide)).toBeDisabled();

        if (context === 'project') {
          await createProject(dialog, `MCP copy replacement ${outcome}`);
          guide = await openGuide(dialog);
        }
        const nextPath = `C:\\Synthetic MCP\\current-${callCount}.jsonl`;
        await guide.getByLabel('Full shared backup path', { exact: true }).fill(nextPath);
        await expect(copyButton(guide)).toHaveAttribute('data-state', 'idle');
        await expect(copyButton(guide)).toBeEnabled();
        const nextConfiguration = await guide.getByRole('textbox', { name: 'Configuration snippet', exact: true }).inputValue();
        const nextIndex = callCount++;
        await copyButton(guide).click();
        await expectCopyCount(page, callCount);
        await settleCopy(page, oldIndex, outcome);
        await expect(copyButton(guide)).toHaveAttribute('data-state', 'pending');
        await expect(copyButton(guide)).toBeDisabled();
        await expect(guide).not.toContainText('SYNTHETIC_MCP_CLIPBOARD_ERROR');
        await settleCopy(page, nextIndex, 'resolve');
        await expect(copyButton(guide)).toHaveAttribute('data-state', 'success');
        await expect(copyButton(guide)).toHaveText('Copied');
        expect(await page.evaluate(index => (window as unknown as ClipboardWindow).mcpClipboardCalls[index]!.text, nextIndex)).toBe(nextConfiguration);
      });
    }
  }
});

test('MCP copy reports clipboard rejection and missing API with a usable retry', async ({ page }) => {
  await installClipboard(page);
  const dialog = await openProjects(page);
  await createProject(dialog, 'MCP clipboard failure project');
  const guide = await openGuide(dialog);
  await guide.getByLabel('Full shared backup path', { exact: true }).fill('C:\\Synthetic MCP\\failure.jsonl');
  await copyButton(guide).click();
  await expectCopyCount(page, 1);
  await settleCopy(page, 0, 'reject');
  await expect(copyButton(guide)).toHaveAttribute('data-state', 'error');
  await expect(guide).toContainText('Could not copy. Try again.');
  await expect(guide).not.toContainText('SYNTHETIC_MCP_CLIPBOARD_ERROR');
  await expect(copyButton(guide)).toBeEnabled();

  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined }));
  await copyButton(guide).click();
  await expect(copyButton(guide)).toHaveAttribute('data-state', 'error');
  await expect(guide).toContainText('Could not copy. Try again.');
  await expectCopyCount(page, 1);

  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
    writeText: (text: string) => new Promise<void>((resolve, reject) => {
      (window as unknown as ClipboardWindow).mcpClipboardCalls.push({ text, resolve,
        reject: () => reject(new Error('SYNTHETIC_MCP_CLIPBOARD_ERROR')) });
    }),
  } }));
  await copyButton(guide).click();
  await expectCopyCount(page, 2);
  await settleCopy(page, 1, 'resolve');
  await expect(copyButton(guide)).toHaveAttribute('data-state', 'success');
  await expect(copyButton(guide)).toHaveText('Copied');
  await expect(guide).not.toContainText('Could not copy. Try again.');
});

test('MCP copy clears feedback on configuration edits and keeps a newer success past an older timer', async ({ page }) => {
  await installClipboard(page);
  await page.clock.install({ time: new Date('2026-12-06T07:00:00.000Z') });
  const dialog = await openProjects(page);
  await createProject(dialog, 'MCP clipboard timer project');
  const guide = await openGuide(dialog);
  await page.clock.pauseAt(new Date('2026-12-06T08:00:00.000Z'));
  await guide.getByLabel('Full shared backup path', { exact: true }).fill('C:\\Synthetic MCP\\timer-a.jsonl');
  await copyButton(guide).click();
  await expectCopyCount(page, 1);
  await settleCopy(page, 0, 'resolve');
  await expect(copyButton(guide)).toHaveAttribute('data-state', 'success');
  await page.clock.fastForward(1_000);
  await guide.getByLabel('Full shared backup path', { exact: true }).fill('C:\\Synthetic MCP\\timer-b.jsonl');
  await expect(copyButton(guide)).toHaveAttribute('data-state', 'idle');
  await expect(copyButton(guide)).toHaveText('Copy snippet');
  await copyButton(guide).click();
  await expectCopyCount(page, 2);
  await settleCopy(page, 1, 'resolve');
  await expect(copyButton(guide)).toHaveAttribute('data-state', 'success');
  await page.clock.fastForward(801);
  await expect(copyButton(guide)).toHaveAttribute('data-state', 'success');
  await expect(copyButton(guide)).toHaveText('Copied');
  await page.clock.fastForward(1_500);
  await expect(copyButton(guide)).toHaveAttribute('data-state', 'idle');
  await expect(copyButton(guide)).toHaveText('Copy snippet');
});

test('MCP copy ignores callbacks after the project library closes and cancels its success timer', async ({ page }) => {
  test.setTimeout(90_000);
  await installClipboard(page);
  await page.clock.install({ time: new Date('2026-12-06T07:00:00.000Z') });
  let dialog = await openProjects(page);
  await createProject(dialog, 'MCP clipboard unmount project');
  let guide = await openGuide(dialog);
  await page.clock.pauseAt(new Date('2026-12-06T08:00:00.000Z'));
  await page.evaluate(() => {
    const state = window as unknown as { mcpCopyTimers: { scheduled: number[]; cancelled: number[] } };
    state.mcpCopyTimers = { scheduled: [], cancelled: [] };
    const schedule = window.setTimeout.bind(window);
    const cancel = window.clearTimeout.bind(window);
    window.setTimeout = ((handler: TimerHandler, timeout?: number, ...args: unknown[]) => {
      const timer = schedule(handler, timeout, ...args);
      if (timeout === 1800) state.mcpCopyTimers.scheduled.push(timer);
      return timer;
    }) as typeof window.setTimeout;
    window.clearTimeout = ((timer?: number) => {
      if (timer !== undefined && state.mcpCopyTimers.scheduled.includes(timer)) state.mcpCopyTimers.cancelled.push(timer);
      cancel(timer);
    }) as typeof window.clearTimeout;
  });
  let callCount = 0;
  for (const outcome of ['resolve', 'reject'] as const) {
    await test.step(`closing the library invalidates an older ${outcome} and clears the timer`, async () => {
      await guide.getByLabel('Full shared backup path', { exact: true }).fill(`C:\\Synthetic MCP\\closing-${outcome}.jsonl`);
      const oldIndex = callCount++;
      await copyButton(guide).click();
      await expectCopyCount(page, callCount);
      await expect(copyButton(guide)).toHaveAttribute('data-state', 'pending');
      const scheduledBefore = await page.evaluate(() => (window as unknown as { mcpCopyTimers: { scheduled: number[] } }).mcpCopyTimers.scheduled.length);
      await dialog.getByRole('button', { name: 'Close', exact: true }).click();
      await expect(dialog).toHaveCount(0);
      await settleCopy(page, oldIndex, outcome);
      expect(await page.evaluate(() => (window as unknown as { mcpCopyTimers: { scheduled: number[] } }).mcpCopyTimers.scheduled.length)).toBe(scheduledBefore);

      dialog = await openProjects(page, false);
      guide = await openGuide(dialog);
      await expectDefaultGuide(guide);
      await guide.getByLabel('Full shared backup path', { exact: true }).fill(`C:\\Synthetic MCP\\timer-before-close-${outcome}.jsonl`);
      const timerIndex = callCount++;
      await copyButton(guide).click();
      await expectCopyCount(page, callCount);
      await settleCopy(page, timerIndex, 'resolve');
      await expect(copyButton(guide)).toHaveAttribute('data-state', 'success');
      const timer = await page.evaluate(() => (window as unknown as { mcpCopyTimers: { scheduled: number[] } }).mcpCopyTimers.scheduled.at(-1));
      expect(timer).toBeDefined();
      await page.clock.fastForward(1_000);
      await dialog.getByRole('button', { name: 'Close', exact: true }).click();
      await expect(dialog).toHaveCount(0);
      await expect.poll(() => page.evaluate(() => (window as unknown as { mcpCopyTimers: { cancelled: number[] } }).mcpCopyTimers.cancelled)).toContain(timer);

      dialog = await openProjects(page, false);
      guide = await openGuide(dialog);
      await expectDefaultGuide(guide);
      await guide.getByLabel('Full shared backup path', { exact: true }).fill(`C:\\Synthetic MCP\\timer-after-close-${outcome}.jsonl`);
      const nextIndex = callCount++;
      await copyButton(guide).click();
      await expectCopyCount(page, callCount);
      await settleCopy(page, nextIndex, 'resolve');
      await expect(copyButton(guide)).toHaveAttribute('data-state', 'success');
      await page.clock.fastForward(801);
      await expect(copyButton(guide)).toHaveAttribute('data-state', 'success');
      await expect(copyButton(guide)).toHaveText('Copied');
      await page.clock.fastForward(1_000);
      await expect(copyButton(guide)).toHaveAttribute('data-state', 'idle');
    });
  }
});
