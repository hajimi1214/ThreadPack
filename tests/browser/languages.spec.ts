import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { dictionary, SUPPORTED_LANGUAGES } from '../../src/i18n';

test.use({ locale: 'en-US' });
const pageErrors = new WeakMap<Page, string[]>();
test.beforeEach(({ page }) => {
  const errors: string[] = [];
  pageErrors.set(page, errors);
  page.on('pageerror', error => errors.push(error.message));
});
test.afterEach(({ page }) => { expect(pageErrors.get(page) ?? []).toEqual([]); });

async function noHorizontalOverflow(page: Page) {
  const layout = await page.evaluate(() => ({ viewport: window.innerWidth, document: document.documentElement.scrollWidth }));
  expect(layout.document).toBeLessThanOrEqual(layout.viewport);
}

async function idle(page: Page) {
  await expect(page.locator('.messages-list')).toHaveAttribute('aria-busy', 'false');
}

async function exportFromDialog(page: Page, exportLabel: string, formatLabel: string): Promise<string> {
  await page.getByRole('button', { name: exportLabel, exact: true }).click();
  const dialog = page.getByRole('dialog');
  const downloadPromise = page.waitForEvent('download');
  await dialog.locator('.export-formats button').filter({ hasText: formatLabel }).click();
  const download = await downloadPromise;
  return readFile((await download.path())!, 'utf8');
}

const outputLabels = {
  en: { transcript: 'Normalized transcript', handoff: '# Handoff:', goal: '## Goal', warning: 'Redaction uses local patterns' },
  zh: { transcript: '标准化对话', handoff: '# 交接包：', goal: '## 目标', warning: '脱敏使用本地模式' },
  ja: { transcript: '正規化された会話記録', handoff: '# 引き継ぎ：', goal: '## 目標', warning: 'マスキングはローカル' },
  fr: { transcript: 'Transcription normalisée', handoff: '# Transmission :', goal: '## Objectif', warning: 'Le masquage utilise' },
  es: { transcript: 'Transcripción normalizada', handoff: '# Traspaso:', goal: '## Objetivo', warning: 'La ocultación usa' },
} as const;

for (const language of SUPPORTED_LANGUAGES) {
  test(`${language.name}: localized demo, cleanup, help, mobile layout, and saved preference`, async ({ page }) => {
    const t = dictionary(language.code);
    if (language.code !== 'en') {
      expect(t.demo).not.toBe(dictionary('en').demo);
      expect(t.help).not.toBe(dictionary('en').help);
      expect(t.stripImages).not.toBe(dictionary('en').stripImages);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const selector = page.getByRole('combobox', { name: 'Language / 语言', exact: true });
    await expect(selector.locator('option')).toHaveText(['English', '简体中文', '日本語', 'Français', 'Español']);
    await selector.selectOption(language.code);
    await expect(selector).toHaveValue(language.code);
    await expect(page.locator('html')).toHaveAttribute('lang', language.htmlLang);
    await expect(page.getByRole('button', { name: t.demo, exact: true })).toBeVisible();
    await expect(page.locator('.landing-showcase').getByRole('heading', { name: t.showcaseTitle, exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: t.help, exact: true })).toBeVisible();
    const skipLink = page.getByRole('link', { name: t.skipToMainContent, exact: true });
    await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); window.scrollTo(0, 0); });
    await page.keyboard.press('Tab');
    await expect(skipLink).toBeFocused();
    expect(await skipLink.evaluate(element => element.getBoundingClientRect().top)).toBeGreaterThanOrEqual(0);
    await page.keyboard.press('Enter');
    await expect(page.locator('main')).toBeFocused();
    await expect(page).toHaveURL(/#main-content$/);
    await noHorizontalOverflow(page);

    await page.getByRole('button', { name: t.showcaseAction, exact: true }).click();
    await idle(page);
    await expect(page.locator('.demo-badge')).toHaveText(t.demoBadge);
    await page.locator('.warnings summary').click();
    await expect(page.locator('.warnings')).toContainText(outputLabels[language.code].warning);
    await page.locator('.warnings summary').click();
    await expect(page.locator('.warnings')).toContainText(outputLabels[language.code].warning);
    const imageSwitch = page.getByRole('switch', { name: t.stripImages, exact: true });
    if (!(await imageSwitch.isVisible())) await page.locator('.settings-toggle').click();
    await expect(page.getByRole('heading', { name: t.recipe, exact: true })).toBeVisible();
    await expect(imageSwitch).toBeVisible();
    await expect(imageSwitch).toHaveAttribute('aria-checked', 'true');
    const imagesRemoved = page.locator('.changes-list > span').filter({ hasText: t.imagesRemoved }).locator('strong');
    await expect(imagesRemoved).toHaveText('1');
    await imageSwitch.click();
    await expect(imageSwitch).toHaveAttribute('aria-checked', 'false');
    await idle(page);
    await expect(imagesRemoved).toHaveText('0');
    await imageSwitch.click();
    await idle(page);
    await expect(imagesRemoved).toHaveText('1');
    const settingsDialog = page.getByRole('dialog', { name: t.recipe, exact: true });
    if (await settingsDialog.isVisible()) await settingsDialog.getByRole('button', { name: t.doneSettings, exact: true }).click();
    await noHorizontalOverflow(page);

    const help = page.getByRole('button', { name: t.help, exact: true });
    await help.click();
    const dialog = page.getByRole('dialog', { name: t.help, exact: true });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { name: t.helpTitle, exact: true })).toBeVisible();
    await expect(dialog.getByRole('heading', { name: t.helpProjectsBackupsTitle, exact: true })).toBeVisible();
    await expect(dialog).toContainText(t.helpProjectsBackupsText);
    await expect(dialog.getByRole('button', { name: t.close, exact: true })).toBeFocused();
    await noHorizontalOverflow(page);
    await page.keyboard.press('Escape');
    await expect(dialog).not.toBeVisible();
    await expect(help).toBeFocused();

    await help.click();
    const helpWithProjectAction = page.getByRole('dialog', { name: t.help, exact: true });
    await helpWithProjectAction.getByRole('button', { name: t.helpOpenProjects, exact: true }).click();
    await expect(helpWithProjectAction).not.toBeVisible();
    const projectLibrary = page.getByRole('dialog', { name: t.projectsTitle, exact: true });
    await expect(projectLibrary).toBeVisible();
    await projectLibrary.getByRole('button', { name: t.close, exact: true }).click();
    await expect(projectLibrary).not.toBeVisible();

    const markdown = await exportFromDialog(page, t.export, t.markdown);
    expect(markdown).toContain(outputLabels[language.code].transcript);
    expect(markdown).toContain('[EMAIL_1]');
    const reportText = await exportFromDialog(page, t.export, t.report);
    const report = JSON.parse(reportText);
    expect(report.stats.emailsRedacted).toBeGreaterThan(0);
    expect(report.warningCount).toBe(report.warnings.length);
    expect(report.warnings.some((warning: string) => warning.includes(outputLabels[language.code].warning))).toBeTruthy();
    expect(Object.hasOwn(report, 'scope')).toBeTruthy();

    await page.getByRole('button', { name: t.buildHandoff, exact: true }).click();
    const handoffPreview = page.locator('.handoff-document');
    await expect(handoffPreview).toContainText(outputLabels[language.code].handoff);
    await expect(handoffPreview).toContainText(outputLabels[language.code].goal);
    const handoffDownload = page.waitForEvent('download');
    await page.getByRole('button', { name: t.downloadHandoff, exact: true }).click();
    expect(await readFile((await (await handoffDownload).path())!, 'utf8')).toContain(outputLabels[language.code].handoff);

    expect(await page.evaluate(() => ({ ...localStorage }))).toEqual({ 'threadpack-language': language.code });
    await page.reload();
    await expect(selector).toHaveValue(language.code);
    await expect(page.locator('html')).toHaveAttribute('lang', language.htmlLang);
    await expect(page.getByRole('button', { name: t.demo, exact: true })).toBeVisible();
    await expect(page.locator('.message-card')).toHaveCount(0);
    await expect(page.locator('.file-summary')).not.toBeVisible();
    expect(await page.evaluate(() => ({ ...localStorage }))).toEqual({ 'threadpack-language': language.code });
    await noHorizontalOverflow(page);
  });
}

test('diagnostics follow the selected interface language after an error', async ({ page }) => {
  await page.goto('/');
  const selector = page.getByRole('combobox', { name: 'Language / 语言', exact: true });
  await selector.selectOption('en');
  await page.getByLabel('Import file', { exact: true }).setInputFiles({
    name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from('{"messages":[not valid JSON]}'),
  });
  const alert = page.getByRole('alert');
  const detail = alert.locator('p');
  await expect(detail).toContainText('Invalid JSON');
  const expected = {
    zh: '本地处理失败', ja: 'ローカル処理に失敗しました',
    fr: 'Le traitement local a échoué', es: 'El procesamiento local falló',
  } as const;
  for (const [language, translated] of Object.entries(expected)) {
    await selector.selectOption(language);
    await expect(detail).toContainText(translated);
    await expect(detail).not.toContainText('Invalid JSON');
  }
});

test.describe('invalid stored preference', () => {
  test.describe('supported browser locale', () => {
    test.use({ locale: 'fr-FR' });
    test('falls back to the supported browser language without restoring conversation data', async ({ page }) => {
      // Stage an invalid preference before startup to simulate an older or modified value.
      await page.addInitScript(() => localStorage.setItem('threadpack-language', 'unsupported-language'));
      await page.goto('/');
      const t = dictionary('fr');
      await expect(page.getByRole('combobox', { name: 'Language / 语言', exact: true })).toHaveValue('fr');
      await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
      await expect(page.getByRole('button', { name: t.demo, exact: true })).toBeVisible();
      await expect(page.locator('.message-card')).toHaveCount(0);
      await expect.poll(() => page.evaluate(() => localStorage.getItem('threadpack-language'))).toBe('fr');
    });
  });

  test.describe('unsupported browser locale', () => {
    test.use({ locale: 'de-DE' });
    test('uses English when neither stored nor browser language is supported', async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem('threadpack-language', '__proto__'));
      await page.goto('/');
      await expect(page.getByRole('combobox', { name: 'Language / 语言', exact: true })).toHaveValue('en');
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');
      await expect(page.getByRole('button', { name: dictionary('en').demo, exact: true })).toBeVisible();
      await expect.poll(() => page.evaluate(() => localStorage.getItem('threadpack-language'))).toBe('en');
    });
  });
});
