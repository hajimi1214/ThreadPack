import { test, expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

test.use({ locale: 'en-US', serviceWorkers: 'block' });

interface MockClient {
  maskedId: string;
  projectId: string;
  permissions: { readProject: true; candidateUpdates: boolean; taskCoordination: boolean };
  createdAt: number;
  updatedAt: number;
  revokedAt: number | null;
  clientHandle: string;
  id?: string;
  token?: string;
  registryPath?: string;
}

interface MockCall { name: string; args: unknown[] }

interface MockHost {
  getManagementCapability: () => Promise<{ status: string; nativeSecretDeliveryAvailable: boolean }>;
  setManagementLocale: (locale: string) => Promise<string>;
  listProjectClients: (projectId: string) => Promise<{ status: string; clients: MockClient[]; registryHandle?: string; registryPath?: string }>;
  issueProjectClient: (projectId: string, registryHandle: string, id: string, candidateUpdates: boolean, taskCoordination: boolean) => Promise<Record<string, unknown>>;
  updateProjectClientPermissions: (projectId: string, clientHandle: string, candidateUpdates: boolean, taskCoordination: boolean) => Promise<Record<string, unknown>>;
  rotateProjectClient: (projectId: string, clientHandle: string) => Promise<Record<string, unknown>>;
  revokeProjectClient: (projectId: string, clientHandle: string) => Promise<Record<string, unknown>>;
}

interface TestWindow extends Window {
  threadpackHost?: MockHost;
  __mcpManagementCalls?: MockCall[];
}

type MockMode = 'cancel-then-issue' | 'unknown';

async function openProjects(page: Page): Promise<Locator> {
  await page.goto('/');
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Local project library', exact: true });
  await expect(dialog.locator('.project-list')).toHaveAttribute('aria-busy', 'false');
  return dialog;
}

async function createProject(dialog: Locator, name: string): Promise<string> {
  const namedField = dialog.getByLabel('Project name', { exact: true }).last();
  await namedField.fill(name);
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  await expect(dialog.locator('.project-detail-heading h3')).toHaveText(name);
  const projectId = await dialog.locator('.project-list-item[aria-pressed="true"]').getAttribute('data-project-id');
  expect(projectId).toBeTruthy();
  return projectId!;
}

async function installManagementHost(page: Page, mode: MockMode) {
  await page.addInitScript((mockMode: MockMode) => {
    const state = window as TestWindow;
    const calls: MockCall[] = [];
    state.__mcpManagementCalls = calls;
    const makeClient = (projectId: string, clientHandle: string, candidateUpdates: boolean, taskCoordination: boolean): MockClient => ({
      maskedId: 'ma••••ed',
      projectId,
      permissions: { readProject: true, candidateUpdates, taskCoordination },
      createdAt: 1_700_000_000_000,
      updatedAt: 1_700_000_000_100,
      revokedAt: null,
      clientHandle,
    });
    state.threadpackHost = {
      getManagementCapability: async () => {
        calls.push({ name: 'capability', args: [] });
        return { status: 'available', nativeSecretDeliveryAvailable: true };
      },
      setManagementLocale: async locale => {
        calls.push({ name: 'locale', args: [locale] });
        return locale;
      },
      listProjectClients: async projectId => {
        const selectionNumber = calls.filter(call => call.name === 'list').length + 1;
        calls.push({ name: 'list', args: [projectId] });
        return { status: 'selected', clients: [], registryHandle: 'registry-list-' + selectionNumber,
          registryPath: 'D:\private\mcp-registry.json' };
      },
      issueProjectClient: async (projectId, registryHandle, id, candidateUpdates, taskCoordination) => {
        calls.push({ name: 'issue', args: [projectId, registryHandle, id, candidateUpdates, taskCoordination] });
        const issueNumber = calls.filter(call => call.name === 'issue').length;
        if (mockMode === 'unknown') return { status: 'OUTCOME_UNKNOWN' };
        if (issueNumber === 1) return { status: 'cancelled', registryHandle: 'registry-after-cancel' };
        return { status: 'issued', registryHandle: 'registry-after-issue',
          client: { ...makeClient(projectId, 'client-after-issue', candidateUpdates, taskCoordination),
            id: 'unmasked-client-id-never-render', token: 'one-time-token-never-render', registryPath: 'D:\private\mcp-registry.json' } };
      },
      updateProjectClientPermissions: async (projectId, clientHandle, candidateUpdates, taskCoordination) => {
        calls.push({ name: 'permissions', args: [projectId, clientHandle, candidateUpdates, taskCoordination] });
        return { status: 'updated', client: makeClient(projectId, 'client-after-permissions', candidateUpdates, taskCoordination) };
      },
      rotateProjectClient: async (projectId, clientHandle) => {
        calls.push({ name: 'rotate', args: [projectId, clientHandle] });
        return { status: 'rotated', client: makeClient(projectId, 'client-after-rotate', true, false) };
      },
      revokeProjectClient: async (projectId, clientHandle) => {
        calls.push({ name: 'revoke', args: [projectId, clientHandle] });
        return { status: 'revoked', maskedId: 'ma••••ed', revokedAt: 1_700_000_001_000 };
      },
    };
  }, mode);
}

async function openManager(dialog: Locator): Promise<Locator> {
  const manager = dialog.locator('.mcp-client-manager');
  await manager.locator('summary').click();
  await expect(manager).toHaveJSProperty('open', true);
  return manager;
}

async function readCalls(page: Page): Promise<MockCall[]> {
  return page.evaluate(() => (window as TestWindow).__mcpManagementCalls ?? []);
}

test('desktop project client management carries fresh registry and client handles through the lifecycle', async ({ page }) => {
  const rawClientId = 'unmasked-client-id-never-render';
  await installManagementHost(page, 'cancel-then-issue');
  const dialog = await openProjects(page);
  const selectedProjectId = await createProject(dialog, 'Client management project');
  await dialog.locator('.project-create-row').getByLabel('Project name', { exact: true }).fill('Other project');
  await dialog.locator('.project-create-row').getByRole('button', { name: 'Create project', exact: true }).click();
  await expect(dialog.locator('.project-list-item')).toHaveCount(2);
  const projectIds = await dialog.locator('.project-list-item').evaluateAll(items =>
    items.map(item => item.getAttribute('data-project-id')).filter((value): value is string => value !== null));
  const otherProjectId = projectIds.find(id => id !== selectedProjectId);
  expect(otherProjectId).toBeTruthy();
  await dialog.locator('.project-list-item[data-project-id="' + otherProjectId + '"]').click();
  await expect(dialog.locator('.project-list-item[aria-pressed="true"]')).toHaveAttribute('data-project-id', otherProjectId!);
  await dialog.locator('.project-list-item[data-project-id="' + selectedProjectId + '"]').click();
  await expect(dialog.locator('.project-list-item[aria-pressed="true"]')).toHaveAttribute('data-project-id', selectedProjectId);

  const manager = await openManager(dialog);
  await expect(manager.getByLabel('New client ID', { exact: true })).toHaveValue('workbuddy');
  await expect(manager.getByLabel('Allow candidate updates', { exact: true })).not.toBeChecked();
  await expect(manager.getByLabel('Allow task coordination', { exact: true })).not.toBeChecked();
  await manager.getByRole('button', { name: 'Select or create registry', exact: true }).click();
  await expect(manager).toContainText('Registry selected. Client records are scoped to this project.');
  await manager.getByLabel('New client ID', { exact: true }).fill(rawClientId);
  await manager.getByRole('button', { name: 'Issue client', exact: true }).click();
  await expect(manager).toContainText('Issuing was cancelled; no client was created.');
  await manager.getByRole('button', { name: 'Issue client', exact: true }).click();
  const client = manager.locator('.mcp-client-item');
  await expect(client).toContainText('ma••••ed');
  await expect(manager.getByLabel('New client ID', { exact: true })).toHaveValue('');

  await client.getByLabel('Allow candidate updates', { exact: true }).check();
  await client.getByRole('button', { name: 'Save permissions', exact: true }).click();
  await expect(manager).toContainText('Client permissions updated.');
  await client.getByRole('button', { name: 'Rotate token', exact: true }).click();
  await expect(manager).toContainText('Token rotated and delivered by a native dialog.');
  await client.getByRole('button', { name: 'Revoke', exact: true }).click();
  await expect(client).toContainText('Revoked');
  await expect(manager).toContainText('Client revoked.');

  const calls = await readCalls(page);
  const operations = calls.filter(call => ['list', 'issue', 'permissions', 'rotate', 'revoke'].includes(call.name));
  expect(operations.map(call => call.name)).toEqual(['list', 'issue', 'issue', 'permissions', 'rotate', 'revoke']);
  expect(operations[0]!.args).toEqual([selectedProjectId]);
  expect(operations[1]!.args).toEqual([selectedProjectId, 'registry-list-1', rawClientId, false, false]);
  expect(operations[2]!.args).toEqual([selectedProjectId, 'registry-after-cancel', rawClientId, false, false]);
  expect(operations[3]!.args).toEqual([selectedProjectId, 'client-after-issue', true, false]);
  expect(operations[4]!.args).toEqual([selectedProjectId, 'client-after-permissions']);
  expect(operations[5]!.args).toEqual([selectedProjectId, 'client-after-rotate']);
  expect(selectedProjectId).not.toBe(otherProjectId);

  const dom = await page.locator('body').evaluate(element => ({ text: element.textContent ?? '', html: element.outerHTML }));
  for (const secret of [rawClientId, 'one-time-token-never-render', 'D:\private\mcp-registry.json',
    'registry-list-1', 'client-after-issue', 'client-after-permissions', 'client-after-rotate']) {
    expect(dom.text).not.toContain(secret);
    expect(dom.html).not.toContain(secret);
  }
});

test('unknown issue outcome requires registry reselection and never retries automatically', async ({ page }) => {
  await installManagementHost(page, 'unknown');
  const dialog = await openProjects(page);
  await createProject(dialog, 'Unknown issue project');
  const manager = await openManager(dialog);
  await manager.getByRole('button', { name: 'Select or create registry', exact: true }).click();
  await manager.getByLabel('New client ID', { exact: true }).fill('uncertain-client');
  await manager.getByRole('button', { name: 'Issue client', exact: true }).click();
  await expect(manager).toContainText('The outcome is unknown. Select the registry again before retrying; do not issue another credential yet.');
  await expect(manager.getByLabel('New client ID', { exact: true })).toHaveValue('');
  expect((await readCalls(page)).filter(call => call.name === 'list')).toHaveLength(1);
  expect((await readCalls(page)).filter(call => call.name === 'issue')).toHaveLength(1);
  await manager.getByRole('button', { name: 'Select or create registry', exact: true }).click();
  await expect.poll(async () => (await readCalls(page)).filter(call => call.name === 'list').length).toBe(2);
  expect((await readCalls(page)).filter(call => call.name === 'issue')).toHaveLength(1);
});

test('credential management explains that browser and PWA runtimes are unsupported', async ({ page }) => {
  const dialog = await openProjects(page);
  await createProject(dialog, 'Browser-only project');
  const manager = await openManager(dialog);
  await expect(manager).toContainText('Credential management is available only in the ThreadPack desktop app, not in a browser or PWA.');
  await expect(manager.getByRole('button', { name: 'Select or create registry', exact: true })).toHaveCount(0);
});
