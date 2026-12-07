import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { bindNewConversationEvidence, prepareEvidenceRevision } from '../../../../../src/projects/evidence-binding.ts';

const scriptPath = fileURLToPath(import.meta.url);
const resultPath = scriptPath.replace(/\.mts$/, '.json');
assert.equal(existsSync(resultPath), false, 'Refusing to overwrite diagnostic evidence');
const sourcePath = 'tests/browser/project-update-revocation-confirmation.spec.ts';
const source = readFileSync(sourcePath, 'utf8');
const digest = (bytes: string | Buffer) => createHash('sha256').update(bytes).digest('hex');
const buildSnapshot = JSON.parse(readFileSync(new URL('./build-source-after-run-1.json', import.meta.url), 'utf8')) as { inputs: { path: string; sha256: string }[] };
const snapshotInputs = () => [...new Set([...buildSnapshot.inputs.map(input => input.path), sourcePath, 'dist/index.html', scriptPath])]
  .map(path => { const bytes = readFileSync(path); return { path, bytes: bytes.length, sha256: digest(bytes) }; });
const servedIdentity = async () => {
  const response = await fetch('http://127.0.0.1:4367/');
  assert.equal(response.status, 200);
  const bytes = Buffer.from(await response.arrayBuffer());
  return { bytes: bytes.length, sha256: digest(bytes) };
};
const beforeInputs = snapshotInputs();
for (const input of buildSnapshot.inputs) assert.equal(beforeInputs.find(actual => actual.path === input.path)!.sha256, input.sha256, `Build input changed: ${input.path}`);
const beforePreview = await servedIdentity();
assert.equal(beforePreview.sha256, beforeInputs.find(input => input.path === 'dist/index.html')!.sha256);
const constants = source.slice(source.indexOf('const fixtureTime ='), source.indexOf('type StoredRecord'))
  .replace('(text: string)', '(text)');
const fixture = source.slice(source.indexOf('async function acceptedUpdateBackup()'), source.indexOf('async function readDatabase('))
  .replace('(): Promise<string>', '()')
  .replace('const fact: ProjectMemoryFact', 'const fact')
  .replace('const proposal: ProjectUpdateProposal', 'const proposal')
  .replace("'decision' as const", "'decision'");
const makeFixture = new Function('createHash', 'bindNewConversationEvidence', 'prepareEvidenceRevision',
  `${constants}\n${fixture}\nreturn { acceptedUpdateBackup, projectName, otherProjectName, proposalId };`)(
  createHash, bindNewConversationEvidence, prepareEvidenceRevision);
const backup = await makeFixture.acceptedUpdateBackup();
const startedAt = new Date().toISOString();
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, serviceWorkers: 'block' });
const page = await context.newPage();
let externalBlocked = 0;
let exitCode = 0;
let safeError: { name: string; message: string } | null = null;
const samples: unknown[] = [];
try {
  await page.route('**/*', async route => {
    if (new URL(route.request().url()).origin === 'http://127.0.0.1:4367') await route.continue();
    else { externalBlocked++; await route.abort('blockedbyclient'); }
  });
  await page.goto('http://127.0.0.1:4367/');
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  const dialog = page.locator('.project-dialog');
  await page.waitForFunction(() => document.querySelector('.project-list')?.getAttribute('aria-busy') === 'false');
  await dialog.getByRole('textbox', { name: 'Project name', exact: true }).first().fill(makeFixture.otherProjectName);
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  await page.waitForFunction(name => [...document.querySelectorAll('.project-list-item.active')].some(element => element.textContent?.includes(name)), makeFixture.otherProjectName);
  const choosing = page.waitForEvent('filechooser');
  await dialog.locator('.project-library-heading').getByRole('button', { name: 'Restore backup', exact: true }).click();
  await (await choosing).setFiles({ name: 'synthetic-update-revocation.jsonl', mimeType: 'application/x-ndjson', buffer: Buffer.from(backup) });
  await dialog.getByRole('region', { name: 'Review backup before restoring', exact: true })
    .getByRole('button', { name: 'Restore as a separate project', exact: true }).click({ timeout: 30_000 });
  await page.waitForFunction(name => [...document.querySelectorAll('.project-list-item.active')].some(element => element.textContent?.includes(name)), makeFixture.projectName);
  const historyRow = dialog.locator(`.project-update-item[data-proposal-id="${makeFixture.proposalId}"]`);
  await historyRow.waitFor({ state: 'visible' });
  const measure = async (label: string) => {
    const metrics = await dialog.evaluate(new Function('root', "\n      const selector = (element) => {\n        if (element === root) return '.project-dialog';\n        const tag = element.tagName.toLowerCase();\n        const classes = [...element.classList].map(name => `.${name}`).join('');\n        const parent = element.parentElement;\n        const ordinal = parent ? [...parent.children].indexOf(element) + 1 : 1;\n        return `${parent && parent !== root ? selector(parent) + ' > ' : '.project-dialog > '}${tag}${classes}:nth-child(${ordinal})`;\n      };\n      const rect = root.getBoundingClientRect();\n      const all = [root, ...root.querySelectorAll('*')].map(element => {\n        const bounds = element.getBoundingClientRect();\n        const style = getComputedStyle(element);\n        return { selector: selector(element), width: bounds.width, left: bounds.left, right: bounds.right,\n          clientWidth: element.clientWidth, scrollWidth: element.scrollWidth,\n          overflowX: style.overflowX, minWidth: style.minWidth, maxWidth: style.maxWidth,\n          display: style.display, flex: style.flex, flexWrap: style.flexWrap, whiteSpace: style.whiteSpace,\n          paddingLeft: style.paddingLeft, paddingRight: style.paddingRight, gap: style.gap };\n      });\n      return { viewportWidth: innerWidth, documentWidth: document.documentElement.scrollWidth,\n        dialog: all[0], beyondDialog: all.filter(element => element.width > 0 && (element.right > rect.right + 1 || element.left < rect.left - 1)),\n        visibleOverflow: all.filter(element => element.clientWidth > 0 && element.scrollWidth > element.clientWidth + 1 && element.overflowX === 'visible'),\n        confirmation: all.filter(element => element.selector.includes('.project-proposal-revoke-confirmation')) };") as (root: HTMLElement) => unknown);
    samples.push({ label, metrics });
  };
  await measure('wide-before-confirmation');
  await page.setViewportSize({ width: 390, height: 844 });
  await measure('narrow-before-confirmation');
  const trigger = historyRow.getByRole('button', { name: 'Revoke accepted update', exact: true });
  await trigger.focus();
  await trigger.press('Enter');
  await dialog.locator('.project-proposal-revoke-confirmation').waitFor({ state: 'visible' });
  await measure('narrow-first-confirmation');
} catch (value) {
  exitCode = 1;
  const error = value as Error;
  safeError = { name: error.name, message: error.message.slice(0, 700) };
} finally {
  await context.close();
  await browser.close();
}
const afterInputs = snapshotInputs();
const afterPreview = await servedIdentity();
const result = { kind: 'single-context synthetic UI DOM diagnosis after run-1 harness serialization failure; not a product spec rerun', startedAt, finishedAt: new Date().toISOString(),
  command: 'E:\\node\\node.exe --import tsx docs/release/evidence/ultimate-stage8/update-revocation-confirmation-20261208/layout-diagnostic-run-2.mts',
  exitCode, safeError, contexts: 1, browser: 'chromium', previewUrl: 'http://127.0.0.1:4367/', externalBlocked,
  trace: false, screenshots: false, video: false, realData: false, providerCalled: false,
  fixtureSha256: digest(backup), fixtureDerivedFromActualSpec: true, beforeInputs, afterInputs,
  inputsStable: JSON.stringify(beforeInputs) === JSON.stringify(afterInputs), beforePreview, afterPreview,
  previewStable: JSON.stringify(beforePreview) === JSON.stringify(afterPreview), samples,
  scope: 'UI creates an empty synthetic project and restores the spec synthetic v8 backup in a fresh ephemeral context, then measures wide/narrow layout before and after opening the first English confirmation. This includes fixture setup writes, but no confirmation/revocation or real file/client/provider calls. No runtime CSS patch applied.' };
writeFileSync(resultPath, JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ exitCode, safeError, sampleCount: samples.length, inputsStable: result.inputsStable, previewStable: result.previewStable, externalBlocked, resultPath }, null, 2));
process.exitCode = exitCode;
