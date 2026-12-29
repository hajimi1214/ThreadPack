const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { comparePackageVersions } = require('./compare-package-version.cjs');
const currentPackageVersion = require('../package.json').version;

if (process.platform !== 'win32') throw new Error('The Windows upgrade smoke test requires Windows.');

const legacyInstallerPath = path.resolve(process.argv[2] || '');
const currentInstallerPath = path.resolve(process.argv[3] || process.argv[2] || '');
function assertInstallerPath(installerPath, label) {
  if (!fs.existsSync(installerPath) || !fs.statSync(installerPath).isFile() || path.extname(installerPath).toLowerCase() !== '.exe') {
    throw new Error(`Pass the ${label} packaged Windows NSIS setup executable.`);
  }
}
assertInstallerPath(legacyInstallerPath, 'legacy');
assertInstallerPath(currentInstallerPath, 'current');
if (process.argv[3] && legacyInstallerPath === currentInstallerPath) {
  throw new Error('Legacy and current NSIS setup executables must be different files for a version-to-version upgrade.');
}

const smokeRoot = path.resolve(process.env.THREADPACK_DESKTOP_SMOKE_ROOT || os.tmpdir());
const smokeRootInfo = fs.lstatSync(smokeRoot, { throwIfNoEntry: false });
if (!smokeRootInfo?.isDirectory() || smokeRootInfo.isSymbolicLink()) throw new Error('THREADPACK_DESKTOP_SMOKE_ROOT must be a regular directory.');

const profilePath = fs.mkdtempSync(path.join(smokeRoot, 'threadpack-installer-smoke-upgrade-'));
const installPath = path.join(profilePath, 'installed');
const installedExecutable = path.join(installPath, 'ThreadPack.exe');
const uninstaller = path.join(installPath, 'Uninstall ThreadPack.exe');
const smokeScript = path.resolve(__dirname, '..', 'desktop', 'smoke-installed.cjs');
const sentinelPath = path.join(profilePath, 'user-data-sentinel.json');
const sentinel = JSON.stringify({ purpose: 'upgrade-retention-smoke', marker: 'threadpack-user-data-retained' }) + '\n';

function installedPackageVersion() {
  const powershellPath = path.join(process.env.SystemRoot || 'C:\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const result = spawnSync(powershellPath, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command',
    '[Console]::Out.Write((Get-Item -LiteralPath $env:THREADPACK_UPGRADE_EXECUTABLE).VersionInfo.FileVersion)'], {
    encoding: 'utf8', timeout: 10_000, windowsHide: true,
    env: { ...process.env, THREADPACK_UPGRADE_EXECUTABLE: installedExecutable },
  });
  const version = result.stdout?.trim();
  if (result.error || result.status !== 0 || typeof version !== 'string' || !/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(version)) {
    throw new Error('The installed application package version is invalid.');
  }
  return version;
}

function run(executable, args, label, timeout, env = process.env) {
  const result = spawnSync(executable, args, { encoding: 'utf8', timeout, windowsHide: true, env });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(label + ' exited with ' + (result.status ?? 'no status') + '.');
}

function waitForInstallDirectoryCleanup(directoryPath, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (fs.existsSync(directoryPath) && fs.readdirSync(directoryPath).length > 0) {
    if (Date.now() >= deadline) throw new Error('The NSIS uninstaller did not finish removing the isolated install directory.');
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250);
  }
}

try {
  run(legacyInstallerPath, ['/S', '/D=' + installPath], 'Legacy NSIS installer', 180_000);
  if (!fs.existsSync(installedExecutable)) throw new Error('The initial installer did not place ThreadPack.exe.');
  const legacyVersion = installedPackageVersion();
  if (process.argv[3] ? legacyVersion === currentPackageVersion : legacyVersion !== currentPackageVersion) {
    throw new Error('The initial installer package version does not match the requested upgrade mode.');
  }
  if (process.argv[3] && comparePackageVersions(currentPackageVersion, legacyVersion) <= 0) {
    throw new Error('The current NSIS package version must be newer than the legacy package version.');
  }
  run(process.execPath, [smokeScript, installedExecutable, ...(process.argv[3] ? ['--legacy-compatibility'] : ['--require-mcp'])], 'Initial installed application smoke', 60_000,
    { ...process.env, THREADPACK_DESKTOP_SMOKE_PROFILE_PATH: profilePath });
  fs.writeFileSync(sentinelPath, sentinel, { encoding: 'utf8', flag: 'wx' });

  run(currentInstallerPath, ['/S', '/D=' + installPath], 'Current NSIS upgrade installer', 180_000);
  const upgradedVersion = installedPackageVersion();
  if (upgradedVersion !== currentPackageVersion || process.argv[3] && upgradedVersion === legacyVersion) {
    throw new Error('The upgraded installation does not contain the expected newer application version.');
  }
  process.stdout.write('Installed package versions: ' + legacyVersion + ' -> ' + upgradedVersion + '.\n');
  const resultPath = path.join(profilePath, 'upgrade-result.json');
  run(installedExecutable, [], 'Upgraded installed application smoke', 60_000, {
    ...process.env,
    THREADPACK_DESKTOP_PROFILE: profilePath,
    THREADPACK_DESKTOP_SMOKE: '1',
    THREADPACK_DESKTOP_SMOKE_RESULT: resultPath,
  });
  const result = JSON.parse(fs.readFileSync(resultPath, 'utf8'));
  if (result.coreOperation?.projectCreated !== false || result.coreOperation?.projectRestored !== true
    || result.coreOperation?.projectPersisted !== true) {
    throw new Error('The upgraded application did not restore the existing project.');
  }
  if (process.argv[3] && (result.coreOperation?.desktopMcpSetup?.launchMode !== 'desktop'
    || result.coreOperation?.desktopMcpSetup?.outputIncludesMcpServer !== true)) {
    throw new Error('The upgraded current application did not expose a packaged desktop MCP setup.');
  }
  if (!fs.existsSync(uninstaller)) throw new Error('The upgraded install did not preserve its uninstaller.');
  run(uninstaller, ['/S', '/currentuser'], 'NSIS upgrade smoke uninstaller', 180_000);
  waitForInstallDirectoryCleanup(installPath);
  if (fs.existsSync(installedExecutable)) throw new Error('ThreadPack.exe remains after upgrade smoke uninstall.');
  const sentinelInfo = fs.lstatSync(sentinelPath, { throwIfNoEntry: false });
  if (!sentinelInfo?.isFile() || sentinelInfo.isSymbolicLink() || fs.readFileSync(sentinelPath, 'utf8') !== sentinel) {
    throw new Error('The upgrade smoke did not retain user data after uninstall.');
  }
  process.stdout.write(`${process.argv[3] ? 'Version-to-version' : 'Same-version'} NSIS upgrade, project restoration, uninstall, and user-data retention passed.\n`);
} finally {
  if (path.dirname(profilePath) !== smokeRoot || !path.basename(profilePath).startsWith('threadpack-installer-smoke-upgrade-')) {
    throw new Error('Refusing to clean an unexpected NSIS upgrade smoke directory.');
  }
  fs.rmSync(profilePath, { recursive: true, force: true, maxRetries: 10, retryDelay: 250 });
}
