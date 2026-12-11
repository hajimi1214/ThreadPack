import { test, expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

test.use({ locale: 'zh-CN', serviceWorkers: 'block' });

type PermissionAction = {
  projectId: string;
  clientHandle: string;
  candidateUpdates: boolean;
  taskCoordination: boolean;
};

async function openProjects(page: Page): Promise<Locator> {
  await page.goto('/');
  await page.getByRole('button', { name: '项目', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '本地项目库', exact: true });
  await expect(dialog.locator('.project-list')).toHaveAttribute('aria-busy', 'false');
  return dialog;
}

async function createProject(dialog: Locator): Promise<string> {
  await dialog.getByLabel('项目名称', { exact: true }).fill('权限管理合成项目');
  await dialog.getByRole('button', { name: '新建项目', exact: true }).click();
  await expect(dialog.locator('.project-detail-heading h3')).toHaveText('权限管理合成项目');
  const projectId = await dialog.locator('.project-list-item[aria-pressed="true"]').getAttribute('data-project-id');
  expect(projectId).toBeTruthy();
  return projectId!;
}

async function openGuide(dialog: Locator): Promise<Locator> {
  const guide = dialog.locator('.mcp-setup-guide');
  await expect(guide).toHaveCount(1);
  if (!await guide.evaluate(element => (element as HTMLDetailsElement).open)) await guide.locator(':scope > summary').click();
  return guide;
}

test('MCP client permissions update, preserve edit on confirmation cancel, and report uncertain result', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('threadpack-language', 'zh');
    const state = window as unknown as Window & {
      threadpackHost?: {
        getManagementCapability: () => Promise<unknown>;
        listProjectClients: (projectId: string) => Promise<unknown>;
        updateProjectClientPermissions: (projectId: string, clientHandle: string, candidateUpdates: boolean, taskCoordination: boolean) => Promise<unknown>;
      };
      mcpPermissionManagementActions: PermissionAction[];
    };
    const row = (projectId: string, maskedId: string, clientHandle: string, updatedAt: number,
      candidateUpdates: boolean, taskCoordination: boolean) => ({
      maskedId, projectId, clientHandle,
      permissions: { readProject: true, candidateUpdates, taskCoordination },
      createdAt: 1_700_000_000_000, updatedAt, revokedAt: null,
    });
    state.mcpPermissionManagementActions = [];
    state.threadpackHost = {
      getManagementCapability: async () => ({ status: 'available', nativeSecretDeliveryAvailable: true, runtimeValidated: false }),
      listProjectClients: async projectId => ({ status: 'selected', clients: [
        row(projectId, 'co••••ex', 'A'.repeat(43), 1_700_000_000_000, true, true),
        row(projectId, 'an••••on', 'B'.repeat(43), 1_700_000_000_000, false, false),
      ] }),
      updateProjectClientPermissions: async (projectId, clientHandle, candidateUpdates, taskCoordination) => {
        state.mcpPermissionManagementActions.push({ projectId, clientHandle, candidateUpdates, taskCoordination });
        if (state.mcpPermissionManagementActions.length === 1) {
          return { status: 'updated', client: row(projectId, 'co••••ex', 'C'.repeat(43), 1_800_000_000_000, false, true) };
        }
        if (state.mcpPermissionManagementActions.length === 2) return { status: 'cancelled', clientHandle: 'D'.repeat(43) };
        return { status: 'OUTCOME_UNKNOWN' };
      },
    };
  });

  const dialog = await openProjects(page);
  const projectId = await createProject(dialog);
  const guide = await openGuide(dialog);
  await guide.getByRole('button', { name: '选择注册表', exact: true }).click();
  const target = guide.locator('.mcp-registry-client').filter({ hasText: 'co••••ex' });
  const other = guide.locator('.mcp-registry-client').filter({ hasText: 'an••••on' });
  await expect(guide).toContainText('这里只显示已保存的登记和权限');
  await expect(target.locator('.mcp-registry-permissions')).toContainText('读取项目: 已授权');

  await target.getByRole('button', { name: '修改权限', exact: true }).click();
  await expect(target.getByLabel('提交候选更新', { exact: true })).toBeChecked();
  await target.getByLabel('提交候选更新', { exact: true }).uncheck();
  await target.getByRole('button', { name: '保存权限', exact: true }).click();
  await expect(target.locator('.mcp-registry-permissions')).toContainText('提交候选更新: 未授权');
  await expect(target.locator('.mcp-registry-permissions')).toContainText('任务协调: 已授权');
  await expect(guide.getByRole('status').filter({ hasText: '客户端权限已更新' })).toBeVisible();
  await expect(other.getByRole('button')).toHaveCount(0);

  await target.getByRole('button', { name: '修改权限', exact: true }).click();
  await target.getByLabel('任务协调', { exact: true }).uncheck();
  await target.getByRole('button', { name: '保存权限', exact: true }).click();
  await expect(target.getByLabel('任务协调', { exact: true })).not.toBeChecked();
  await expect(target.getByRole('button', { name: '保存权限', exact: true })).toBeEnabled();
  await expect(other.getByRole('button')).toHaveCount(0);

  await target.getByRole('button', { name: '保存权限', exact: true }).click();
  await expect(guide.getByRole('alert').filter({ hasText: '权限可能已更改，但结果不确定' })).toBeVisible();
  await expect(guide.locator('.mcp-registry-client')).toHaveCount(0);

  const actions = await page.evaluate(() => (window as unknown as Window & {
    mcpPermissionManagementActions: PermissionAction[];
  }).mcpPermissionManagementActions);
  expect(actions).toEqual([
    { projectId, clientHandle: 'A'.repeat(43), candidateUpdates: false, taskCoordination: true },
    { projectId, clientHandle: 'C'.repeat(43), candidateUpdates: false, taskCoordination: false },
    { projectId, clientHandle: 'D'.repeat(43), candidateUpdates: false, taskCoordination: false },
  ]);
});

test('MCP client revocation requires confirmation before calling the host', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('threadpack-language', 'zh');
    const state = window as unknown as Window & {
      threadpackHost?: {
        getManagementCapability: () => Promise<unknown>;
        listProjectClients: (projectId: string) => Promise<unknown>;
        revokeProjectClient: (projectId: string, clientHandle: string) => Promise<unknown>;
      };
      mcpRevokeActions: Array<{ projectId: string; clientHandle: string }>;
    };
    const clientHandle = 'A'.repeat(43);
    state.mcpRevokeActions = [];
    state.threadpackHost = {
      getManagementCapability: async () => ({ status: 'available', nativeSecretDeliveryAvailable: true, runtimeValidated: false }),
      listProjectClients: async projectId => ({ status: 'selected', clients: [{
        maskedId: 'co••••ex', projectId, clientHandle,
        permissions: { readProject: true, candidateUpdates: true, taskCoordination: true },
        createdAt: 1_700_000_000_000, updatedAt: 1_700_000_000_000, revokedAt: null,
      }] }),
      revokeProjectClient: async (projectId, handle) => {
        state.mcpRevokeActions.push({ projectId, clientHandle: handle });
        return { status: 'revoked', maskedId: 'co••••ex', revokedAt: 1_800_000_000_000 };
      },
    };
  });

  const dialog = await openProjects(page);
  const projectId = await createProject(dialog);
  const guide = await openGuide(dialog);
  await guide.getByRole('button', { name: '选择注册表', exact: true }).click();
  const target = guide.locator('.mcp-registry-client').filter({ hasText: 'co••••ex' });
  const revoke = target.getByRole('button', { name: '撤销访问权限', exact: true });
  await expect(revoke).toBeVisible();

  await revoke.click();
  const confirmation = target.getByRole('group', { name: '确认撤销此客户端凭据？', exact: true });
  await expect(confirmation).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as Window & {
    mcpRevokeActions: Array<unknown>;
  }).mcpRevokeActions)).toHaveLength(0);

  await confirmation.getByRole('button', { name: '取消', exact: true }).click();
  await expect(confirmation).toHaveCount(0);
  await expect(revoke).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as Window & {
    mcpRevokeActions: Array<unknown>;
  }).mcpRevokeActions)).toHaveLength(0);

  await revoke.click();
  await expect(confirmation).toBeVisible();
  await confirmation.getByRole('button', { name: '撤销访问权限', exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as Window & {
    mcpRevokeActions: Array<{ projectId: string; clientHandle: string }>;
  }).mcpRevokeActions.length)).toBe(1);
  expect(await page.evaluate(() => (window as unknown as Window & {
    mcpRevokeActions: Array<{ projectId: string; clientHandle: string }>;
  }).mcpRevokeActions)).toEqual([{ projectId, clientHandle: 'A'.repeat(43) }]);
});
