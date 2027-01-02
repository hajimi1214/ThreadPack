import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { after, test } from 'node:test';
import { unzipSync } from 'fflate';
import { cleanWindowsPackageIntermediates, createWindowsBuilderEnvironment, resolveWindowsArtifactPaths, resolveWindowsBuilderCacheDirectory, resolveWindowsOutputDirectory, resolveWindowsPackageOptions, selectWindowsArtifactPaths, validateWindowsArtifacts, writeWindowsArtifactChecksumManifest } from '../scripts/package-windows-desktop.mjs';

const { comparePackageVersions } = createRequire(import.meta.url)('../scripts/compare-package-version.cjs') as {
  comparePackageVersions: (leftVersion: string, rightVersion: string) => number;
};

const configPath = join(process.cwd(), 'desktop', 'electron-builder.json');
const ciWorkflowPath = join(process.cwd(), '.github', 'workflows', 'ci.yml');
const candidateWorkflowPath = join(process.cwd(), '.github', 'workflows', 'windows-candidate.yml');
const installerSmokePath = join(process.cwd(), 'scripts', 'smoke-windows-installer.cjs');
const upgradeSmokePath = join(process.cwd(), 'scripts', 'smoke-windows-upgrade.cjs');
const desktopBuildPath = join(process.cwd(), 'scripts', 'build-desktop.mjs');
const desktopMainPath = join(process.cwd(), 'desktop', 'main.cjs');
const desktopLauncherPath = join(process.cwd(), 'scripts', 'windows', 'Launch-ThreadPack-Desktop.ps1');
const packagedSmokePath = join(process.cwd(), 'desktop', 'smoke-installed.cjs');
const portableBundleScriptPath = join(process.cwd(), 'scripts', 'prepare-portable-bundle.cjs');
const portableBundleArchiveScriptPath = join(process.cwd(), 'scripts', 'archive-portable-bundle.cjs');
const webCliPortableScriptPath = join(process.cwd(), 'scripts', 'package-portable.mjs');
const portableBundleTestRoot = resolve(process.env.THREADPACK_PORTABLE_BUNDLE_TEST_ROOT ?? tmpdir());
const portableBundleFixtures: string[] = [];

after(async () => {
  for (const directory of portableBundleFixtures) {
    const target = resolve(directory);
    assert.equal(dirname(target), portableBundleTestRoot, 'Fixture cleanup must remain directly under the configured test directory.');
    assert.ok(basename(target).startsWith('threadpack-portable-bundle-'), 'Fixture cleanup must target only this test prefix.');
    await rm(target, { recursive: true, force: true });
  }
});

async function createPortableBundleFixture(includeMcp = true) {
  await mkdir(portableBundleTestRoot, { recursive: true });
  const root = await mkdtemp(join(portableBundleTestRoot, 'threadpack-portable-bundle-'));
  portableBundleFixtures.push(root);
  const source = join(root, 'release', 'windows-installer', 'win-unpacked');
  await mkdir(join(source, 'resources'), { recursive: true });
  await mkdir(join(source, 'resources', 'nested'), { recursive: true });
  await writeFile(join(source, 'ThreadPack.exe'), 'synthetic executable');
  await writeFile(join(source, 'resources', 'app.asar'), 'synthetic asar');
  if (includeMcp) await writeFile(join(source, 'resources', 'mcp-server-cli.mjs'), 'synthetic MCP entry');
  await writeFile(join(source, 'resources', 'nested', 'runtime.dat'), 'nested runtime');
  return { root, source, destination: join(root, 'release', 'windows-installer', 'ThreadPack-Portable-Bundle') };
}

function runPortableBundle(root: string, source = 'release/windows-installer/win-unpacked', zip?: string) {
  return spawnSync(process.execPath, [portableBundleScriptPath, source, ...(zip ? ['--zip', zip] : [])], { cwd: root, encoding: 'utf8', windowsHide: true });
}

function runPortableBundleArchive(root: string, bundle = 'release/windows-installer/ThreadPack-Portable-Bundle', archive = 'release/windows-installer/ThreadPack-Portable-Bundle.zip') {
  return spawnSync(process.execPath, [portableBundleArchiveScriptPath, bundle, '--out', archive], { cwd: root, encoding: 'utf8', windowsHide: true });
}

function sha256(bytes: Uint8Array) {
  return createHash('sha256').update(bytes).digest('hex');
}

test('Web/CLI portable packaging pins the Windows x64 Node runtime before executing it', async () => {
  const packageMetadata = JSON.parse(await readFile(join(process.cwd(), 'package.json'), 'utf8')) as { scripts: Record<string, string> };
  assert.match(packageMetadata.scripts['package:portable'] ?? '', /npm run build:web && npm run build:cli && node scripts\/package-portable\.mjs/);
  const script = await readFile(webCliPortableScriptPath, 'utf8');
  assert.match(script, /const pinnedNodeVersion = 'v24.14.1'/);
  assert.match(script, /const pinnedNodeSha256 = '58e74bf02fc5bbacc41dcb8bef089961cd5bddd37830b87784e4fc624d145d1f'/);
  assert.match(script, /process.arch !== 'x64'/);
  const checksumPosition = script.indexOf("createHash('sha256').update(readFileSync(runtime)).digest('hex')");
  const executePosition = script.indexOf("execFileSync(runtime, ['--version']");
  assert.ok(checksumPosition >= 0 && executePosition > checksumPosition, 'Runtime bytes must be pinned before executing node.exe.');
  assert.match(script, /runtimeVersion: pinnedNodeVersion/);
  assert.match(script, /runtimeSha256,/);
});

async function listFiles(directory: string, prefix = ''): Promise<string[]> {
  const files: string[] = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const relativePath = prefix ? prefix + '/' + entry.name : entry.name;
    if (entry.isDirectory()) files.push(...await listFiles(join(directory, entry.name), relativePath));
    else files.push(relativePath);
  }
  return files.sort();
}

test('Windows installer packages only built UI and the desktop host', async () => {
  const config = JSON.parse(await readFile(configPath, 'utf8')) as {
    appId?: string;
    productName?: string;
    asar?: boolean;
    electronDist?: string;
    directories?: { output?: string };
    files?: string[];
    extraResources?: { from: string; to: string }[];
    extraMetadata?: { main?: string };
    win?: { icon?: string; target?: string[] };
    portable?: { artifactName?: string; requestExecutionLevel?: string; unpackDirName?: string | false };
  };

  assert.equal(config.appId, 'com.threadpack.desktop');
  assert.equal(config.productName, 'ThreadPack');
  assert.equal(config.asar, true);
  assert.equal(config.electronDist, 'node_modules/electron/dist');
  assert.equal(config.directories?.output, 'release/windows-installer');
  assert.equal(config.extraMetadata?.main, 'desktop/main.cjs');
  assert.equal(config.win?.icon, 'public/icons/icon-512.png');
  assert.deepEqual(config.win?.target, ['nsis', 'portable']);
  assert.deepEqual(config.files, [
    'dist/**/*',
    'dist-desktop/management-registry.mjs',
    'desktop/main.cjs',
    'desktop/portable-profile.cjs',
    'desktop/management-adapter.cjs',
    'desktop/management-dialogs.cjs',
    'desktop/mcp-probe.cjs',
    'desktop/mcp-config-check.cjs',
    'desktop/mcp-auth-probe.cjs',
    'desktop/preload.cjs',
    'desktop/security.cjs',
  ]);
  assert.deepEqual(config.extraResources, [
    { from: 'dist-desktop/mcp-server-cli.mjs', to: 'mcp-server-cli.mjs' },
    { from: 'scripts/windows/Run-ThreadPack-Mcp.ps1', to: 'Run-ThreadPack-Mcp.ps1' },
  ]);
  assert.equal(config.portable?.artifactName, 'ThreadPack-${version}-Windows-${arch}-Portable.${ext}');
  assert.equal(config.portable?.requestExecutionLevel, 'user');
  assert.equal(config.portable?.unpackDirName, false);
});

test('Windows desktop package wrapper rejects missing, empty and stale installer artifacts', async () => {
  const fixture = await createPortableBundleFixture();
  const packageMetadata = JSON.parse(await readFile(join(process.cwd(), 'package.json'), 'utf8')) as { version: string; scripts: Record<string, string> };
  assert.ok(packageMetadata.scripts['package:windows']?.includes('npm run build:web && npm run build:desktop && node scripts/package-windows-desktop.mjs'));
  assert.ok(packageMetadata.scripts['package:windows']?.includes('--clean-intermediates'));
  const config = JSON.parse(await readFile(configPath, 'utf8')) as {
    directories?: { output?: string };
    nsis?: { artifactName?: string };
    portable?: { artifactName?: string };
  };
  const artifacts = resolveWindowsArtifactPaths(fixture.root, packageMetadata.version, config);
  assert.deepEqual(artifacts.map(path => basename(path)), [
    `ThreadPack-${packageMetadata.version}-Windows-x64-Setup.exe`,
    `ThreadPack-${packageMetadata.version}-Windows-x64-Portable.exe`,
  ]);
  const buildStartedAt = Date.now();
  assert.throws(() => validateWindowsArtifacts(artifacts, buildStartedAt), /missing or is not a regular file/);

  await mkdir(dirname(artifacts[0]), { recursive: true });
  await writeFile(artifacts[0], 'old setup');
  await writeFile(artifacts[1], 'old portable');
  const staleTime = new Date(buildStartedAt - 10_000);
  await Promise.all(artifacts.map(path => utimes(path, staleTime, staleTime)));
  assert.throws(() => validateWindowsArtifacts(artifacts, buildStartedAt), /was not produced by this build/);

  await writeFile(artifacts[0], 'new setup');
  await writeFile(artifacts[1], '');
  const freshTime = new Date(buildStartedAt + 2_000);
  await Promise.all(artifacts.map(path => utimes(path, freshTime, freshTime)));
  assert.throws(() => validateWindowsArtifacts(artifacts, buildStartedAt), /is empty/);

  await writeFile(artifacts[1], 'new portable');
  await utimes(artifacts[1], freshTime, freshTime);
  assert.doesNotThrow(() => validateWindowsArtifacts(artifacts, buildStartedAt));
});

test('Windows desktop package writes a SHA-256 manifest only for selected artifacts', async () => {
  const fixture = await createPortableBundleFixture(false);
  const setupPath = join(fixture.root, 'ThreadPack-Setup.exe');
  const portablePath = join(fixture.root, 'ThreadPack-Portable.exe');
  const outsidePath = join(dirname(fixture.root), `${basename(fixture.root)}-outside.exe`);
  const wrapper = await readFile(join(process.cwd(), 'scripts', 'package-windows-desktop.mjs'), 'utf8');
  assert.match(wrapper, /rmSync\(join\(outputDirectory, 'SHA256SUMS\.txt'\), \{ force: true \}\)/);
  assert.match(wrapper, /await writeWindowsArtifactChecksumManifest\(artifacts, outputDirectory\)/);
  await writeFile(setupPath, 'setup payload');
  await writeFile(portablePath, 'portable payload');
  await writeFile(outsidePath, 'outside payload');
  try {
    const manifestPath = await writeWindowsArtifactChecksumManifest([setupPath, portablePath], fixture.root);
    const lines = (await readFile(manifestPath, 'utf8')).trim().split(/\r?\n/);
    assert.deepEqual(lines, [setupPath, portablePath].map(path =>
      `${createHash('sha256').update(path === setupPath ? 'setup payload' : 'portable payload').digest('hex')}  ${basename(path)}`));
    await writeWindowsArtifactChecksumManifest([setupPath], fixture.root);
    assert.equal((await readFile(manifestPath, 'utf8')).trim().split(/\r?\n/).length, 1);
    await assert.rejects(writeWindowsArtifactChecksumManifest([outsidePath], fixture.root), /only unique, non-empty artifact files/);
  } finally {
    await rm(outsidePath, { force: true });
  }
});

test('Windows desktop package wrapper uses only an empty external output directory override', async () => {
  await mkdir(portableBundleTestRoot, { recursive: true });
  const config = JSON.parse(await readFile(configPath, 'utf8')) as { directories?: { output?: string } };
  const externalOutput = join(portableBundleTestRoot, `threadpack-package-output-${process.pid}-${Date.now()}`);
  const projectJunction = join(portableBundleTestRoot, `threadpack-project-junction-${process.pid}-${Date.now()}`);
  assert.equal(resolveWindowsOutputDirectory(process.cwd(), config), resolve(process.cwd(), 'release/windows-installer'));
  assert.equal(resolveWindowsOutputDirectory(process.cwd(), config, ['--out', externalOutput]), externalOutput);
  assert.throws(() => resolveWindowsOutputDirectory(process.cwd(), config, ['--out', 'relative/output']), /absolute output directory/);
  assert.throws(() => resolveWindowsOutputDirectory(process.cwd(), config, ['--out', join(process.cwd(), 'release', 'isolated')]), /outside the project checkout/);
  try {
    await symlink(resolve(process.cwd()), projectJunction, 'junction');
    assert.throws(() => resolveWindowsOutputDirectory(process.cwd(), config, ['--out', join(projectJunction, 'release', 'redirected')]), /resolve outside the project checkout/);
    await mkdir(externalOutput);
    await writeFile(join(externalOutput, 'keep.txt'), 'existing package data');
    assert.throws(() => resolveWindowsOutputDirectory(process.cwd(), config, ['--out', externalOutput]), /must be empty/);
  } finally {
    if (await readdir(externalOutput).then(() => true, () => false)) {
      assert.equal(dirname(resolve(externalOutput)), portableBundleTestRoot, 'Fixture cleanup must remain directly under the configured test directory.');
      assert.ok(basename(externalOutput).startsWith('threadpack-package-output-'));
      await rm(externalOutput, { recursive: true, force: true });
    }
    await rm(projectJunction, { force: true });
  }
});

test('Windows desktop package wrapper selects a single artifact target without changing the default', async () => {
  const config = JSON.parse(await readFile(configPath, 'utf8')) as {
    directories?: { output?: string };
    nsis?: { artifactName?: string };
    portable?: { artifactName?: string };
  };
  const version = JSON.parse(await readFile(join(process.cwd(), 'package.json'), 'utf8')).version as string;
  const output = join(portableBundleTestRoot, 'threadpack-targeted-package-' + process.pid + '-' + Date.now());
  const allArtifacts = resolveWindowsArtifactPaths(process.cwd(), version, config, output);
  assert.deepEqual(resolveWindowsPackageOptions(process.cwd(), config, ['--out', output]), { outputDirectory: output, target: 'all', cleanIntermediates: false });
  assert.deepEqual(resolveWindowsPackageOptions(process.cwd(), config, ['--target', 'portable', '--out', output]), { outputDirectory: output, target: 'portable', cleanIntermediates: false });
  assert.deepEqual(resolveWindowsPackageOptions(process.cwd(), config, ['--out', output, '--clean-intermediates']), { outputDirectory: output, target: 'all', cleanIntermediates: true });
  assert.deepEqual(resolveWindowsPackageOptions(process.cwd(), config,
    ['--clean-intermediates', '--out', output, '--target', 'all', '--clean-intermediates']), {
    outputDirectory: output, target: 'all', cleanIntermediates: true,
  });
  assert.deepEqual(resolveWindowsPackageOptions(process.cwd(), config, ['--clean-intermediates']), {
    outputDirectory: resolveWindowsOutputDirectory(process.cwd(), config), target: 'all', cleanIntermediates: true,
  });
  assert.deepEqual(selectWindowsArtifactPaths(allArtifacts, 'portable'), [allArtifacts[1]]);
  assert.deepEqual(selectWindowsArtifactPaths(allArtifacts, 'setup'), [allArtifacts[0]]);
  assert.deepEqual(selectWindowsArtifactPaths(allArtifacts, 'all'), allArtifacts);
  assert.throws(() => resolveWindowsPackageOptions(process.cwd(), config, ['--target', 'portable']), /Use --out/);
  assert.throws(() => resolveWindowsPackageOptions(process.cwd(), config, ['--out', output, '--target', 'zip']), /target all, setup, or portable/);
  assert.throws(() => resolveWindowsPackageOptions(process.cwd(), config, ['--out', output, '--target', 'portable', '--target', 'setup']), /Use --out/);
  assert.deepEqual(resolveWindowsPackageOptions(process.cwd(), config,
    ['--out', output, '--clean-intermediates', '--clean-intermediates']), {
    outputDirectory: output, target: 'all', cleanIntermediates: true,
  });
});

test('Windows packaging cleanup removes only large intermediate directories', async () => {
  const output = await mkdtemp(join(tmpdir(), 'threadpack-package-cleanup-'));
  try {
    await mkdir(join(output, 'win-unpacked'));
    await writeFile(join(output, 'win-unpacked', 'payload.dat'), 'intermediate');
    await mkdir(join(output, '.icon-ico'));
    await writeFile(join(output, '.icon-ico', 'icon.ico'), 'intermediate');
    await writeFile(join(output, 'ThreadPack-Setup.exe'), 'setup');
    await writeFile(join(output, 'latest.yml'), 'update metadata');
    assert.deepEqual(cleanWindowsPackageIntermediates(output), ['win-unpacked', '.icon-ico']);
    assert.equal(await readFile(join(output, 'ThreadPack-Setup.exe'), 'utf8'), 'setup');
    assert.equal(await readFile(join(output, 'latest.yml'), 'utf8'), 'update metadata');
    await assert.rejects(readdir(join(output, 'win-unpacked')));
    await assert.rejects(readdir(join(output, '.icon-ico')));
  } finally {
    await rm(output, { recursive: true, force: true });
  }
});

test('Windows packaging cleanup removes only current-run NSIS archives after an interrupted build', async () => {
  const output = await mkdtemp(join(tmpdir(), 'threadpack-package-interrupted-cleanup-'));
  const buildStartedAt = Date.now() - 1_000;
  const staleArchive = join(output, 'threadpack-1.7.2-rc.1-x64.nsis.7z');
  const currentArchive = join(output, 'threadpack-1.7.2-rc.1-x64-2.nsis.7z');
  const currentDebug = join(output, 'builder-debug.yml');
  const unrelatedArchive = join(output, 'unrelated.nsis.7z');
  try {
    await writeFile(staleArchive, 'pre-existing archive');
    const oldTime = new Date(buildStartedAt - 60_000);
    await utimes(staleArchive, oldTime, oldTime);
    await writeFile(currentArchive, 'partial current-run archive');
    await writeFile(currentDebug, 'current-run debug output');
    await writeFile(unrelatedArchive, 'unrelated file');
    await mkdir(join(output, 'win-unpacked'));
    await writeFile(join(output, 'win-unpacked', 'partial.dat'), 'partial output');
    assert.deepEqual(cleanWindowsPackageIntermediates(output, buildStartedAt), ['win-unpacked', 'threadpack-1.7.2-rc.1-x64-2.nsis.7z', 'builder-debug.yml']);
    assert.equal(await readFile(staleArchive, 'utf8'), 'pre-existing archive');
    assert.equal(await readFile(unrelatedArchive, 'utf8'), 'unrelated file');
    await assert.rejects(readFile(currentArchive));
    await assert.rejects(readFile(currentDebug));
    await assert.rejects(readdir(join(output, 'win-unpacked')));
    const wrapper = await readFile(join(process.cwd(), 'scripts', 'package-windows-desktop.mjs'), 'utf8');
    assert.match(wrapper, /process\.once\('SIGINT', interrupt\)/);
    assert.match(wrapper, /taskkill\.exe/);
    assert.match(wrapper, /cleanWindowsPackageIntermediates\(outputDirectory, buildStartedAt\)/);
  } finally {
    await rm(output, { recursive: true, force: true });
  }
});

test('Windows packaging cleanup preserves a builder debug file from an earlier run', async () => {
  const output = await mkdtemp(join(tmpdir(), 'threadpack-package-stale-debug-'));
  const debugPath = join(output, 'builder-debug.yml');
  try {
    await writeFile(debugPath, 'previous-run debug output');
    const buildStartedAt = Date.now() + 1_000;
    assert.deepEqual(cleanWindowsPackageIntermediates(output, buildStartedAt), []);
    assert.equal(await readFile(debugPath, 'utf8'), 'previous-run debug output');
  } finally {
    await rm(output, { recursive: true, force: true });
  }
});

test('desktop MCP client-config check is bounded and returns sanitized status only', async () => {
  const checker = await readFile(join(process.cwd(), 'desktop', 'mcp-config-check.cjs'), 'utf8');
  const main = await readFile(desktopMainPath, 'utf8');
  assert.match(checker, /--check/);
  assert.match(checker, /--client-config/);
  assert.match(checker, /MAX_OUTPUT_BYTES/);
  assert.match(checker, /readyForCurrentProcess/);
  assert.doesNotMatch(checker, /configPath.*resolve|backupPath.*resolve/);
  assert.match(main, /threadpack:mcp:config-check/);
  assert.match(main, /showOpenDialog/);
  assert.match(main, /args\[2\]/);
  assert.match(main, /connectionLogPath/);
  assert.match(checker, /sanitizeConnectionLog/);
});

test('packaged portable desktop exposes only the managed authenticated read-only probe', async () => {
  const main = await readFile(desktopMainPath, 'utf8');
  const preload = await readFile(join(process.cwd(), 'desktop', 'preload.cjs'), 'utf8');
  assert.match(main, /threadpack:mcp:auth-probe:availability/);
  assert.match(main, /managedMcpProbeAvailable/);
  assert.match(main, /Run-ThreadPack-Mcp\.ps1/);
  const probeStart = main.indexOf("ipcMain.handle('threadpack:mcp:auth-probe'");
  const probeEnd = main.indexOf("ipcMain.handle('threadpack:mcp:config-check'", probeStart);
  assert.ok(probeStart >= 0 && probeEnd > probeStart);
  assert.match(main.slice(probeStart, probeEnd), /runDesktopMcpAuthProbe/);
  assert.doesNotMatch(main.slice(probeStart, probeEnd), /PORTABLE_EXECUTABLE_FILE/);
  assert.match(preload, /probeManagedMcpClient/);
  assert.match(preload, /getManagedMcpProbeAvailability/);
});

test('portable desktop launcher uses PowerShell ACL cmdlets and verifies profile access', async () => {
  const launcher = await readFile(desktopLauncherPath, 'utf8');

  assert.doesNotMatch(launcher, /\[System\.IO\.Directory\]::(?:Get|Set)AccessControl\s*\(/);
  assert.match(launcher, /\$acl\s*=\s*Get-Acl\s+-LiteralPath\s+\$target/);
  assert.match(launcher, /Set-Acl\s+-LiteralPath\s+\$target\s+-AclObject\s+\$acl/);
  assert.match(launcher, /\$verified\s*=\s*Get-Acl\s+-LiteralPath\s+\$target/);
  assert.match(launcher, /\$acl\.SetAccessRuleProtection\(\$true,\s*\$false\)/);
  assert.match(launcher, /\$allowedSids\s*=\s*@\(\$currentSid,\s*\$systemSid,\s*\$administratorsSid\)/);
  assert.match(launcher, /if \(\$insecure -and -not \$created -and @\(Get-ChildItem -LiteralPath \$target -Force\)\.Count -gt 0\)/);
  assert.match(launcher, /Assert-NoReparseAncestors -Path \$target/);
  assert.match(launcher, /if \(-not \$verified\.AreAccessRulesProtected -or \$verified\.GetOwner\(\[System\.Security\.Principal\.SecurityIdentifier\]\)\.Value -ne \$currentSid\)/);
  assert.match(launcher, /if \(\(\(\[int\]\$verifiedRights\[\$sidValue\]\) -band \$fullControl\) -ne \$fullControl\)/);
});

test('portable desktop launcher verifies the packaged web entry before browser launch', async () => {
  const launcher = await readFile(desktopLauncherPath, 'utf8');
  assert.match(launcher, /Get-ThreadPackFileHash -Path \$htmlPath/);
  assert.match(launcher, /\$manifest\.files\.PSObject\.Properties\[\$webEntry\]/);
  assert.match(launcher, /\$webEntryRecord\.Value\.bytes -ne \$htmlInfo\.Length/);
  assert.match(launcher, /portable Web entry failed its package integrity check/);
});

test('portable desktop launcher rejects a tampered Web entry before browser launch', async context => {
  if (process.platform !== 'win32') {
    context.skip('The packaged browser launcher check requires Windows PowerShell.');
    return;
  }
  await mkdir(portableBundleTestRoot, { recursive: true });
  const fixture = await mkdtemp(join(portableBundleTestRoot, 'threadpack-portable-bundle-launcher-'));
  portableBundleFixtures.push(fixture);
  const webEntry = 'ThreadPack-1.7.1.html';
  const html = Buffer.from('<!doctype html><title>ThreadPack</title>', 'utf8');
  const launcherPath = join(fixture, 'Launch-ThreadPack-Desktop.ps1');
  const htmlPath = join(fixture, webEntry);
  await writeFile(htmlPath, html);
  await writeFile(join(fixture, 'PORTABLE-MANIFEST.json'), JSON.stringify({
    format: 'threadpack_windows_portable', webEntry, files: { [webEntry]: { bytes: html.byteLength, sha256: sha256(html) } },
  }));
  await writeFile(launcherPath, await readFile(desktopLauncherPath));
  const powershell = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const runCheck = () => spawnSync(powershell, ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
    '-File', launcherPath, '-Check'], { encoding: 'utf8', timeout: 15_000, windowsHide: true });
  const valid = runCheck();
  assert.equal(valid.status, 0, valid.stdout + '\n' + valid.stderr);
  await writeFile(htmlPath, Buffer.concat([html, Buffer.from('<!-- changed -->', 'utf8')]));
  const tampered = runCheck();
  assert.notEqual(tampered.status, 0, tampered.stdout + '\n' + tampered.stderr);
  assert.doesNotMatch(tampered.stdout + tampered.stderr, new RegExp(fixture.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'));
});

test('Windows installer is per-user and configured to retain local data on uninstall', async () => {
  const config = JSON.parse(await readFile(configPath, 'utf8')) as {
    nsis?: {
      oneClick?: boolean;
      perMachine?: boolean;
      allowElevation?: boolean;
      createDesktopShortcut?: boolean;
      createStartMenuShortcut?: boolean;
      deleteAppDataOnUninstall?: boolean;
      runAfterFinish?: boolean;
    };
  };

  assert.equal(config.nsis?.oneClick, true);
  assert.equal(config.nsis?.perMachine, false);
  assert.equal(config.nsis?.allowElevation, false);
  assert.equal(config.nsis?.createDesktopShortcut, true);
  assert.equal(config.nsis?.createStartMenuShortcut, true);
  assert.equal(config.nsis?.deleteAppDataOnUninstall, false);
  assert.equal(config.nsis?.runAfterFinish, false);
});

test('desktop build includes the existing MCP server as a bundled packaged entry point', async () => {
  const build = await readFile(desktopBuildPath, 'utf8');
  const main = await readFile(desktopMainPath, 'utf8');
  const entry = await readFile(join(process.cwd(), 'desktop', 'mcp-server-cli.ts'), 'utf8');
  const smoke = await readFile(packagedSmokePath, 'utf8');
  assert.ok(build.includes("entryPoints: ['desktop/mcp-server-cli.ts']"));
  assert.ok(build.includes("outfile: 'dist-desktop/mcp-server-cli.mjs'"));
  assert.ok(main.includes("path.join(process.resourcesPath, 'mcp-server-cli.mjs')"));
  assert.ok(main.includes("ELECTRON_RUN_AS_NODE: '1'"));
  assert.ok(main.includes('runDesktopMcpProbe'));
  assert.ok(main.includes('threadpack:mcp:probe'));
  assert.ok(main.includes('getManagedMcpProbeAvailability'));
  assert.match(smoke, /managedMcpProbeAvailability.*managedMcpProbeAvailable/);
  assert.ok(entry.includes('runMcpClientCommand(arguments_.slice(1))'));
  assert.ok(entry.includes("if (arguments_[1] !== 'probe')"));
  assert.ok(entry.includes("await runMcpServer(arguments_, __THREADPACK_VERSION__)"));
  assert.ok(smoke.includes('tools/list'));
  assert.ok(smoke.includes('threadpack_project_context'));
  assert.ok(smoke.includes('Packaged desktop MCP'));
  assert.match(smoke, /THREADPACK_DESKTOP_SMOKE_ROOT/);
  assert.match(smoke, /THREADPACK_DESKTOP_SMOKE_TIMEOUT_MS/);
  assert.match(smoke, /portableProfileMode \|\| expectNoMcp \? 120_000 : 60_000/);
  assert.match(smoke, /smokeTimeoutMs > 180_000/);
  assert.match(smoke, /smokeRootInfo\.isSymbolicLink\(\)/);
  assert.match(smoke, /path\.dirname\(profilePath\) !== smokeRoot/);
});

test('candidate workflow uploads smoke-tested Windows packages without publishing a release', async () => {
  const ciWorkflow = await readFile(ciWorkflowPath, 'utf8');
  const workflow = await readFile(candidateWorkflowPath, 'utf8');
  assert.match(ciWorkflow, /branches:\s*\[main, 'release-candidate\/\*\*'\]/);
  assert.match(workflow, /branches:\s*\['release-candidate\/\*\*'\]/);
  assert.match(workflow, /npm run package:windows/);
  assert.match(workflow, /THREADPACK_DESKTOP_SMOKE_ROOT/);
  assert.match(workflow, /id: package/);
  assert.match(workflow, /Tee-Object -FilePath artifacts\/windows-package\.log/);
  assert.match(workflow, /Upload packaging diagnostics/);
  assert.match(workflow, /steps\.package\.outcome == 'failure'/);
  assert.match(workflow, /GITHUB_STEP_SUMMARY/);
  assert.match(workflow, /Select-Object -Last 100/);
  assert.match(workflow, /REDACTED/);
  assert.match(workflow, /Upload packaging diagnostic log/);
  assert.match(workflow, /Fail candidate workflow after uploading diagnostics/);
  assert.match(workflow, /Read candidate package version/);
  assert.match(workflow, /THREADPACK_WINDOWS_VERSION/);
  assert.match(workflow, /desktop\/smoke-portable-executable\.cjs/);
  assert.match(workflow, /scripts\/smoke-windows-installer\.cjs/);
  assert.match(workflow, /smoke-windows-installer\.cjs.*THREADPACK_WINDOWS_VERSION.*--verify-config-download/);
  assert.match(workflow, /scripts\/archive-portable-bundle\.cjs release\/windows-installer\/ThreadPack-Portable-Bundle --out release\/windows-installer\/ThreadPack-Portable-Bundle\.zip/);
  assert.match(workflow, /ThreadPack-Portable-Bundle\.zip/);
  assert.match(workflow, /actions\/upload-artifact@v4/);
  assert.match(workflow, /Verify package manifest and hash portable bundle/);
  assert.match(workflow, /SHA256SUMS\.txt/);
  assert.match(workflow, /The package checksum does not match/);
  assert.match(workflow, /The package checksum manifest is missing a Setup or Portable executable/);
  assert.doesNotMatch(workflow, /ThreadPack-1\.7\.1-Windows-x64-(?:Setup|Portable)\.exe/);
  assert.doesNotMatch(workflow, /gh release (?:create|upload)|actions\/create-release|release\.publish/);
  assert.doesNotMatch(workflow, /branches:\s*\[main\]/);
});

test('Windows CI uses an ACL-protected per-user MCP test root and removes only its fixture', async () => {
  const workflow = await readFile(ciWorkflowPath, 'utf8');
  const mcpTests = await readFile(join(process.cwd(), 'tests', 'mcp.test.ts'), 'utf8');
  assert.match(workflow, /Prepare protected Windows MCP test root/);
  assert.match(workflow, /SetAccessRuleProtection\(\$true, \$false\)/);
  assert.match(workflow, /THREADPACK_MCP_TEST_ROOT=/);
  assert.match(workflow, /THREADPACK_MCP_PROBE_TEST_ROOT=/);
  assert.match(workflow, /THREADPACK_ACL_PROFILE_ROOT=/);
  assert.match(workflow, /always\(\).*runner\.os == 'Windows'/);
  assert.match(workflow, /Refusing to remove a path outside the runner user ACL fixture prefix/);
  assert.match(workflow, /GetDirectoryName\(\$resolvedRoot\)/);
  assert.match(workflow, /Join-Path \$profileBase \("threadpack-mcp-acl-/);
  assert.match(mcpTests, /process\.env\.THREADPACK_MCP_TEST_ROOT/);
});

test('candidate workflow prepares and smoke-tests the portable bundle', async () => {
  const script = await readFile(portableBundleScriptPath, 'utf8');
  const workflow = await readFile(candidateWorkflowPath, 'utf8');
  const installedSmoke = await readFile(packagedSmokePath, 'utf8');
  const portableProfile = await readFile(join(process.cwd(), 'desktop', 'portable-profile.cjs'), 'utf8');
  const portableExecutableSmoke = await readFile(join(process.cwd(), 'desktop', 'smoke-portable-executable.cjs'), 'utf8');
  const desktopMain = await readFile(desktopMainPath, 'utf8');
  const packageWindowsDesktop = await readFile(join(process.cwd(), 'scripts', 'package-windows-desktop.mjs'), 'utf8');
  assert.match(script, /release/);
  assert.match(script, /win-unpacked/);
  assert.match(script, /ThreadPack\.exe/);
  assert.match(script, /path\.join\(destination, 'resources', 'app\.asar'\)/);
  assert.match(script, /path\.join\(destination, 'resources', 'mcp-server-cli\.mjs'\)/);
  assert.match(script, /ThreadPack-Portable-Bundle/);
  assert.match(script, /Start-ThreadPack\.cmd/);
  assert.match(script, /Start-ThreadPack-MCP\.cmd/);
  assert.match(script, /README-PORTABLE\.txt/);
  assert.match(script, /SHA256SUMS\.txt/);
  assert.match(script, /--zip/);
  assert.match(script, /Compress-Archive/);
  assert.match(script, /INCOMPLETE/);
  assert.match(script, /symbolic link/);
  assert.match(script, /THREADPACK_PORTABLE_PROFILE=1/);
  assert.match(script, /ELECTRON_RUN_AS_NODE=1/);
  assert.match(installedSmoke, /--portable-profile/);
  assert.match(installedSmoke, /Start-ThreadPack\.cmd/);
  assert.match(installedSmoke, /Start-ThreadPack-MCP\.cmd/);
  assert.match(installedSmoke, /mcpLaunchAvailable \|\| portableProfileMode/);
  assert.equal((installedSmoke.match(/windowsVerbatimArguments: portableProfileMode/g) ?? []).length, 2);
  assert.match(installedSmoke, /portableDataPath/);
  assert.match(installedSmoke, /fs\.lstatSync\(filePath\)[\s\S]*?error\.code === 'ENOENT'/);
  assert.match(installedSmoke, /lstatIfPresent\(portableDataPath\)/);
  assert.match(installedSmoke, /lstatIfPresent\(portableIncompletePath\)/);
  assert.match(installedSmoke, /portableIncompleteIdentity/);
  assert.match(installedSmoke, /markerInfo\?\.isFile\(\) && !markerInfo\.isSymbolicLink\(\)/);
  assert.match(installedSmoke, /!bundleInfo\.isDirectory\(\)[\s\S]*?!dataInfo\?\.isDirectory\(\)/);
  assert.match(installedSmoke, /targetInfo\.isSymbolicLink\(\)/);
  assert.match(portableProfile, /path\.join\(path\.dirname\(executablePath\), 'data'\)/);
  assert.match(portableExecutableSmoke, /spawn\(portableExecutable/);
  assert.match(portableExecutableSmoke, /--enable-logging=file/);
  assert.match(portableExecutableSmoke, /readPortableSmokeLog\(electronLogPath\)/);
  assert.match(portableExecutableSmoke, /THREADPACK_DESKTOP_SMOKE_TRACE/);
  assert.match(portableExecutableSmoke, /TEMP: portableTempDirectory/);
  assert.match(portableExecutableSmoke, /threadpack-single-file-portable-temp-/);
  assert.match(desktopMain, /smoke-app-trace\.jsonl/);
  assert.match(desktopMain, /portable-profile-check-failed/);
  assert.match(desktopMain, /THREADPACK_DESKTOP_SMOKE_TRACE/);
  assert.match(desktopMain, /appendFileSync\(resolvedTracePath/);
  assert.match(portableExecutableSmoke, /taskkill\.exe/);
  assert.match(portableExecutableSmoke, /const preservedFiles = smokePassed \|\| !portableDirectoryProtected \? \[\] : \['smoke-diagnostics\.json'\]/);
  assert.match(portableExecutableSmoke, /Portable smoke workspace cleanup was incomplete/);
  assert.match(portableExecutableSmoke, /Portable smoke retained only bounded diagnostics at/);
  assert.match(packageWindowsDesktop, /selectWindowsArtifactPaths\(allArtifacts, target\)/);
  assert.match(packageWindowsDesktop, /target === 'setup' \? 'nsis' : 'portable'/);
  assert.match(workflow, /prepare-portable-bundle\.cjs release\/windows-installer\/win-unpacked/);
  assert.match(workflow, /ThreadPack-Portable-Bundle\/ThreadPack\.exe --require-mcp --portable-profile/);
  assert.match(workflow, /- uses: actions\/upload-artifact@v4\s+if: steps\.package\.outcome == 'success'[\s\S]+?path: release\/windows-installer/);
  assert.match(workflow, /Upload Windows candidate smoke diagnostics[\s\S]+?if: always\(\) && failure\(\) && steps\.package\.outcome == 'success'[\s\S]+?ThreadPack-Windows-smoke-failure-/);
});

test('portable bundle copies the app, writes launchers, and verifies all file checksums', async () => {
  const { root, source, destination } = await createPortableBundleFixture();
  const result = runPortableBundle(root);
  assert.equal(result.status, 0, result.stdout + '\n' + result.stderr);

  for (const relativePath of ['ThreadPack.exe', 'resources/app.asar', 'resources/mcp-server-cli.mjs', 'resources/nested/runtime.dat']) {
    assert.deepEqual(await readFile(join(destination, ...relativePath.split('/'))), await readFile(join(source, ...relativePath.split('/'))));
  }
  const launcher = await readFile(join(destination, 'Start-ThreadPack.cmd'), 'utf8');
  assert.match(launcher, /THREADPACK_PORTABLE_PROFILE=1/);
  assert.match(launcher, /ThreadPack\.exe/);
  assert.doesNotMatch(launcher, /threadpack-portable-profile/);
  const mcpLauncher = await readFile(join(destination, 'Start-ThreadPack-MCP.cmd'), 'utf8');
  assert.match(mcpLauncher, /ELECTRON_RUN_AS_NODE=1/);
  assert.match(mcpLauncher, /mcp-server-cli\.mjs/);
  assert.match(mcpLauncher, /%\*/);
  assert.match(await readFile(join(destination, 'README-PORTABLE.txt'), 'utf8'), /portable profile/i);

  const checksumLines = (await readFile(join(destination, 'SHA256SUMS.txt'), 'utf8')).trim().split(/\r?\n/);
  const checksums = checksumLines.map(line => {
    const match = line.match(/^([a-f0-9]{64})  (.+)$/);
    assert.ok(match, 'Checksum line must contain a SHA-256 digest and relative path.');
    return { digest: match[1], name: match[2] };
  });
  assert.deepEqual(checksums.map(entry => entry.name).sort(),
    (await listFiles(destination)).filter(name => name !== 'SHA256SUMS.txt' && name !== 'INCOMPLETE'));
  for (const entry of checksums) assert.equal(sha256(await readFile(join(destination, ...entry.name.split('/')))), entry.digest, entry.name);
  assert.ok(!(await listFiles(destination)).includes('INCOMPLETE'));
});

test('portable bundle can create a shareable ZIP without the incomplete marker', async context => {
  if (process.platform !== 'win32') {
    context.skip('ZIP creation uses the Windows PowerShell archive provider.');
    return;
  }
  const { root, destination } = await createPortableBundleFixture();
  const zipRelative = 'release/windows-installer/ThreadPack-Portable-Bundle.zip';
  const result = runPortableBundle(root, 'release/windows-installer/win-unpacked', zipRelative);
  assert.equal(result.status, 0, result.stdout + '\n' + result.stderr);
  const archive = unzipSync(await readFile(join(root, zipRelative)));
  const names = Object.keys(archive);
  const normalizedNames = names.map(name => name.replace(/\\/g, '/'));
  assert.ok(normalizedNames.some(name => name.endsWith('ThreadPack.exe')));
  assert.ok(normalizedNames.some(name => name.endsWith('SHA256SUMS.txt')));
  assert.ok(!normalizedNames.some(name => name.endsWith('INCOMPLETE')));
  assert.ok(!normalizedNames.some(name => /(^|\/)data(\/|$)/.test(name)));
  assert.ok(!(await listFiles(destination)).includes('INCOMPLETE'));
});

test('portable bundle archive verifies the manifest and refuses replacement', async context => {
  if (process.platform !== 'win32') {
    context.skip('ZIP creation uses the Windows PowerShell archive provider.');
    return;
  }
  const { root, destination } = await createPortableBundleFixture();
  const prepared = runPortableBundle(root);
  assert.equal(prepared.status, 0, prepared.stdout + '\\n' + prepared.stderr);
  const archiveRelative = 'release/windows-installer/ThreadPack-Portable-Bundle.zip';
  const result = runPortableBundleArchive(root, 'release/windows-installer/ThreadPack-Portable-Bundle', archiveRelative);
  assert.equal(result.status, 0, result.stdout + '\\n' + result.stderr);
  const archive = unzipSync(await readFile(join(root, archiveRelative)));
  const entries = new Map(Object.entries(archive).map(([name, bytes]) => [name.replace(/\\/g, '/').replace(/^ThreadPack-Portable-Bundle\//, ''), bytes]));
  const checksumLines = (await readFile(join(destination, 'SHA256SUMS.txt'), 'utf8')).trim().split(/\r?\n/);
  const payloadNames = checksumLines.map(line => {
    const match = line.match(/^([a-f0-9]{64})  (.+)$/);
    assert.ok(match, 'Portable Bundle manifest entries must be valid.');
    return match[2];
  });
  assert.deepEqual([...entries.keys()].sort(), [...payloadNames, 'SHA256SUMS.txt'].sort());
  for (const name of [...payloadNames, 'SHA256SUMS.txt']) {
    assert.deepEqual(Buffer.from(entries.get(name)!), await readFile(join(destination, ...name.split('/'))), name);
  }
  assert.ok(![...entries.keys()].some(name => name === 'INCOMPLETE' || /(^|\/)data(\/|$)/.test(name)));
  const refused = runPortableBundleArchive(root, 'release/windows-installer/ThreadPack-Portable-Bundle', archiveRelative);
  assert.equal(refused.status, 1, refused.stdout + '\\n' + refused.stderr);
});

test('portable bundle failures retain INCOMPLETE and refuse overwriting existing output', async () => {
  const incomplete = await createPortableBundleFixture(false);
  const failed = runPortableBundle(incomplete.root);
  assert.equal(failed.status, 1, failed.stdout + '\n' + failed.stderr);
  assert.match(await readFile(join(incomplete.destination, 'INCOMPLETE'), 'utf8'), /incomplete/i);
  await assert.rejects(readFile(join(incomplete.destination, 'SHA256SUMS.txt')), { code: 'ENOENT' });

  const existing = await createPortableBundleFixture();
  await mkdir(existing.destination);
  await writeFile(join(existing.destination, 'keep.txt'), 'preserve this output');
  const refused = runPortableBundle(existing.root);
  assert.equal(refused.status, 1, refused.stdout + '\n' + refused.stderr);
  assert.equal(await readFile(join(existing.destination, 'keep.txt'), 'utf8'), 'preserve this output');
  await assert.rejects(readFile(join(existing.destination, 'INCOMPLETE')), { code: 'ENOENT' });
});

test('portable bundle rejects source paths outside release before creating output', async () => {
  const { root } = await createPortableBundleFixture();
  const refused = runPortableBundle(root, 'outside/win-unpacked');
  assert.equal(refused.status, 1, refused.stdout + '\n' + refused.stderr);
  await assert.rejects(readFile(join(root, 'outside', 'ThreadPack-Portable-Bundle', 'INCOMPLETE')), { code: 'ENOENT' });
});

test('portable bundle rejects symbolic links and preserves its failure marker', async context => {
  const { root, source, destination } = await createPortableBundleFixture();
  const outside = join(root, 'outside');
  await mkdir(outside);
  try {
    await symlink(outside, join(source, 'linked-runtime'), process.platform === 'win32' ? 'junction' : 'dir');
  } catch (error) {
    if (['EPERM', 'EACCES', 'ENOTSUP'].includes((error as NodeJS.ErrnoException).code ?? '')) {
      context.skip('The host does not permit creating a symbolic-link fixture.');
      return;
    }
    throw error;
  }
  const refused = runPortableBundle(root);
  assert.equal(refused.status, 1, refused.stdout + '\n' + refused.stderr);
  assert.match(await readFile(join(destination, 'INCOMPLETE'), 'utf8'), /incomplete/i);
});

test('NSIS smoke uses an isolated temporary install, packaged launch check, and uninstall', async () => {
  const script = await readFile(installerSmokePath, 'utf8');
  const packagedSmoke = await readFile(packagedSmokePath, 'utf8');
  assert.match(script, /process\.platform !== 'win32'/);
  assert.match(script, /threadpack-installer-smoke-/);
  assert.match(script, /THREADPACK_DESKTOP_SMOKE_ROOT/);
  assert.match(script, /smokeRootInfo\.isSymbolicLink\(\)/);
  assert.match(script, /run\(installerPath, \[\s*'\/S'/);
  assert.match(script, /desktop', 'smoke-installed\.cjs/);
  assert.match(script, /--require-mcp/);
  assert.match(script, /--verify-config-download/);
  assert.match(packagedSmoke, /--verify-config-download/);
  assert.match(packagedSmoke, /configDownloadRequested/);
  assert.match(packagedSmoke, /configDownloadCompleted/);
  assert.match(packagedSmoke, /configDownloadTokenFree/);
  assert.match(await readFile(desktopMainPath, 'utf8'), /if \(\$\{JSON\.stringify\(verifySmokeConfigDownload\)\} && probeBackupPath\)/);
  assert.match(packagedSmoke, /legacyCompatibilityMode/);
  assert.match(script, /user-data-sentinel\.json/);
  assert.match(script, /THREADPACK_DESKTOP_SMOKE_PROFILE_PATH/);
  assert.match(script, /TEMP: profilePath, TMP: profilePath, TMPDIR: profilePath/);
  assert.match(script, /'NSIS installer', 180_000, smokeEnvironment/);
  assert.match(script, /'NSIS cleanup after smoke failure', 180_000, smokeEnvironment/);
  assert.match(script, /'NSIS uninstaller', 180_000, smokeEnvironment/);
  assert.match(packagedSmoke, /THREADPACK_DESKTOP_SMOKE_PROFILE_PATH/);
  assert.match(packagedSmoke, /ownsProfilePath/);
  assert.match(script, /Uninstall ThreadPack\.exe/);
  assert.match(script, /run\(uninstaller, \[\s*'\/S', '\/currentuser'\s*\]/);
  assert.match(script, /waitForInstallDirectoryCleanup\(installPath\)/);
  assert.ok(script.includes('fs.rmSync(profilePath, { recursive: true, force: true, maxRetries: 10, retryDelay: 250 })'));
});

test('Windows candidate workflow runs the NSIS same-version data-retention smoke', async () => {
  const workflow = await readFile(candidateWorkflowPath, 'utf8');
  assert.match(workflow, /smoke-windows-upgrade\.cjs/);
  assert.match(workflow, /Upgrade and retain user data on NSIS candidate/);
  assert.match(workflow, /Build synthetic 1\.7\.0 legacy Setup for versioned upgrade smoke/);
  assert.match(workflow, /git archive --format=zip/);
  assert.match(workflow, /2313c447f885950ebb407c03c188edd382d2e540/);
  assert.match(workflow, /package\.version = '1\.7\.0'/);
  assert.match(workflow, /ConvertFrom-Json -AsHashtable/);
  assert.ok(workflow.includes("$lock['packages']['']['version'] = '1.7.0'"));
  assert.match(workflow, /THREADPACK_LEGACY_SETUP/);
  assert.match(workflow, /GITHUB_RUN_ID/);
  assert.doesNotMatch(workflow, /Remove-Item -LiteralPath \$legacyRoot/);
});

test('Windows candidate workflow runs task coordination with a protected MCP registry root', async () => {
  const workflow = await readFile(candidateWorkflowPath, 'utf8');
  const registryFixture = await readFile(join(process.cwd(), 'tests', 'browser', 'helpers', 'mcp-client-registry.ts'), 'utf8');
  const trustFixture = await readFile(join(process.cwd(), 'tests', 'browser', 'helpers', 'project-trust.ts'), 'utf8');
  assert.match(workflow, /Prepare protected Windows MCP test root/);
  assert.match(workflow, /THREADPACK_MCP_TEST_ROOT=\$root/);
  assert.match(workflow, /threadpack-candidate-mcp-acl-\{0\}-\{1\}/);
  assert.match(workflow, /SetAccessRuleProtection\(\$true, \$false\)/);
  assert.match(workflow, /'S-1-5-18'/);
  assert.match(workflow, /'S-1-5-32-544'/);
  assert.match(workflow, /AreAccessRulesProtected/);
  assert.match(workflow, /Install Chromium for Windows coordination regression/);
  assert.match(workflow, /project-coordination\.spec\.ts --workers=1/);
  assert.match(workflow, /THREADPACK_ACL_PROFILE_ROOT=\$root/);
  assert.match(workflow, /Remove protected Windows MCP test root/);
  assert.match(workflow, /if: always\(\)/);
  assert.match(workflow, /rootName\.StartsWith\('threadpack-candidate-mcp-acl-'/);
  assert.match(registryFixture, /process\.env\.THREADPACK_MCP_TEST_ROOT/);
  assert.match(registryFixture, /testInfo\.parallelIndex \+ '-' \+ testInfo\.retry/);
  assert.match(trustFixture, /toBeEnabled\(\)/);
});

test('Windows candidate packaging is gated by prerequisite diagnostics', async () => {
  const packageManifest = JSON.parse(await readFile(join(process.cwd(), 'package.json'), 'utf8')) as {
    scripts?: Record<string, string>;
  };
  const workflow = await readFile(candidateWorkflowPath, 'utf8');
  const quickstart = await readFile(join(process.cwd(), 'docs', 'release', 'candidate-quickstart.txt'), 'utf8');
  const preflightPosition = workflow.indexOf('id: preflight');
  const packagePosition = workflow.indexOf('name: Package Windows candidate');

  assert.equal(packageManifest.scripts?.['diagnose:windows'], 'node scripts/diagnose-windows-candidate.cjs');
  assert.ok(preflightPosition >= 0 && packagePosition > preflightPosition);
  assert.match(workflow, /if: steps\.preflight\.outcome == 'success'/);
  assert.match(workflow, /--output-dir release\/windows-installer/);
  assert.match(workflow, /--cache-dir release\/\.electron-builder-cache/);
  assert.match(workflow, /GITHUB_STEP_SUMMARY/);
  assert.match(quickstart, /npm run diagnose:windows/);
});

test('NSIS upgrade smoke restores the project and retains user data', async () => {
  const script = await readFile(upgradeSmokePath, 'utf8');
  assert.match(script, /threadpack-installer-smoke-upgrade-/);
  assert.match(script, /Current NSIS upgrade installer/);
  assert.match(script, /legacyInstallerPath/);
  assert.match(script, /currentInstallerPath/);
  assert.match(script, /installedPackageVersion/);
  assert.match(script, /currentPackageVersion/);
  assert.match(script, /THREADPACK_UPGRADE_EXECUTABLE/);
  assert.match(script, /VersionInfo.FileVersion/);
  assert.match(script, /comparePackageVersions\(currentPackageVersion, legacyVersion\) <= 0/);
  assert.match(script, /expected newer application version/);
  assert.match(script, /must be different files for a version-to-version upgrade/);
  assert.match(script, /legacy-compatibility/);
  assert.match(script, /upgraded current application did not expose a packaged desktop MCP setup/);
  assert.match(script, /THREADPACK_DESKTOP_SMOKE_PROFILE_PATH/);
  assert.match(script, /THREADPACK_DESKTOP_PROFILE/);
  assert.match(script, /projectRestored/);
  assert.match(script, /user-data-sentinel|upgrade-retention-smoke/);
  assert.match(script, /Uninstall ThreadPack\.exe/);
});

test('NSIS upgrade version ordering requires a strictly newer semantic version', () => {
  assert.equal(comparePackageVersions('1.7.2-rc.1', '1.7.0'), 1);
  assert.equal(comparePackageVersions('1.7.2', '1.7.2-rc.1'), 1);
  assert.equal(comparePackageVersions('1.7.2-rc.2', '1.7.2-rc.1'), 1);
  assert.equal(comparePackageVersions('1.7.2-rc.1', '1.7.2-rc.2'), -1);
  assert.equal(comparePackageVersions('1.7.2-rc.1', '1.7.2'), -1);
  assert.equal(comparePackageVersions('1.7.2', '1.7.2'), 0);
  assert.throws(() => comparePackageVersions('1.07.2', '1.7.0'), /Invalid package version/);
});

test('Windows packaging keeps electron-builder cache beside the selected output', () => {
  const output = resolve('D:', 'ThreadPack-Windows-Candidate', 'release');
  assert.equal(resolveWindowsBuilderCacheDirectory(output), resolve('D:', 'ThreadPack-Windows-Candidate', '.electron-builder-cache'));
  assert.equal(resolveWindowsBuilderCacheDirectory(resolve('D:', 'ThreadPack-Windows-Candidate', 'nested', 'release')),
    resolve('D:', 'ThreadPack-Windows-Candidate', 'nested', '.electron-builder-cache'));
  const temp = resolve('D:', 'ThreadPack-Windows-Candidate', 'release', '.threadpack-builder-temp-test');
  assert.deepEqual(createWindowsBuilderEnvironment({ PATH: 'inherited', ELECTRON_BUILDER_CACHE: 'old-cache', TEMP: 'old-temp', TMP: 'old-tmp' }, output, temp), {
    PATH: 'inherited', ELECTRON_BUILDER_CACHE: resolve('D:', 'ThreadPack-Windows-Candidate', '.electron-builder-cache'),
    TEMP: temp, TMP: temp,
  });
});
