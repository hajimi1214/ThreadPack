const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

if (process.platform !== 'win32') throw new Error('The NSIS installation smoke test requires Windows.');

const installerPath = path.resolve(process.argv[2] || '');
const uiOnly = process.argv.includes('--ui-only');
const verifyConnectionLog = process.argv.includes('--verify-connection-log');
const verifyConfigDownload = process.argv.includes('--verify-config-download');
if (uiOnly && (verifyConnectionLog || verifyConfigDownload)) {
  throw new Error('--ui-only cannot be combined with MCP connection-log or configuration-download checks.');
}
if (!fs.existsSync(installerPath) || !fs.statSync(installerPath).isFile()
  || path.extname(installerPath).toLowerCase() !== '.exe') {
  throw new Error('Pass the packaged Windows NSIS setup executable.');
}

const smokeRoot = path.resolve(process.env.THREADPACK_DESKTOP_SMOKE_ROOT || os.tmpdir());
const smokeRootInfo = fs.lstatSync(smokeRoot, { throwIfNoEntry: false });
if (!smokeRootInfo?.isDirectory() || smokeRootInfo.isSymbolicLink()) {
  throw new Error('THREADPACK_DESKTOP_SMOKE_ROOT must be an existing regular directory.');
}
const profilePath = fs.mkdtempSync(path.join(smokeRoot, 'threadpack-installer-smoke-'));
const smokeEnvironment = { ...process.env, TEMP: profilePath, TMP: profilePath, TMPDIR: profilePath };
const installPath = path.join(profilePath, 'installed');
const userDataSentinelPath = path.join(profilePath, 'user-data-sentinel.json');
const userDataSentinel = JSON.stringify({ purpose: 'uninstall-retention-smoke', marker: 'threadpack-local-data-retained' }) + String.fromCharCode(10);
const installedExecutable = path.join(installPath, 'ThreadPack.exe');
const uninstaller = path.join(installPath, 'Uninstall ThreadPack.exe');
const smokeScript = path.resolve(__dirname, '..', 'desktop', 'smoke-installed.cjs');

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

function cleanupIsolatedInstall() {
  const installInfo = fs.lstatSync(installPath, { throwIfNoEntry: false });
  if (!installInfo) return true;
  if (!installInfo.isDirectory() || installInfo.isSymbolicLink()) return false;
  if (fs.readdirSync(installPath).length === 0) return true;
  const uninstallerInfo = fs.lstatSync(uninstaller, { throwIfNoEntry: false });
  if (!uninstallerInfo?.isFile() || uninstallerInfo.isSymbolicLink()) return false;
  try {
    run(uninstaller, ['/S', '/currentuser'], 'NSIS cleanup after smoke failure', 180_000, smokeEnvironment);
    waitForInstallDirectoryCleanup(installPath);
    return !fs.existsSync(installedExecutable);
  } catch {
    return false;
  }
}

try {
  fs.writeFileSync(userDataSentinelPath, userDataSentinel, { encoding: 'utf8', flag: 'wx' });
  run(installerPath, ['/S', '/D=' + installPath], 'NSIS installer', 180_000, smokeEnvironment);
  if (!fs.existsSync(installedExecutable) || !fs.statSync(installedExecutable).isFile()) {
    throw new Error('The NSIS installer did not place ThreadPack.exe at its isolated destination.');
  }
  process.stdout.write(`Installed files: ${fs.readdirSync(installPath).join(', ')}\n`);
  run(process.execPath, [smokeScript, installedExecutable, ...(uiOnly ? ['--legacy-compatibility'] : ['--require-mcp']),
    ...(verifyConnectionLog ? ['--verify-connection-log'] : []),
    ...(verifyConfigDownload ? ['--verify-config-download'] : [])],
    'Installed app startup smoke', 60_000,
    { ...smokeEnvironment, THREADPACK_DESKTOP_SMOKE_PROFILE_PATH: profilePath });
  if (!fs.existsSync(uninstaller) || !fs.statSync(uninstaller).isFile()) {
    throw new Error('The NSIS installer did not create its expected uninstaller.');
  }
  run(uninstaller, ['/S', '/currentuser'], 'NSIS uninstaller', 180_000, smokeEnvironment);
  waitForInstallDirectoryCleanup(installPath);
  const remaining = fs.existsSync(installPath) ? fs.readdirSync(installPath) : [];
  process.stdout.write(`Files remaining after uninstall: ${remaining.join(', ') || '(none)'}\n`);
  if (remaining.includes('ThreadPack.exe')) throw new Error('ThreadPack.exe remains after NSIS uninstall.');
  const sentinelInfo = fs.lstatSync(userDataSentinelPath, { throwIfNoEntry: false });
  if (!sentinelInfo?.isFile() || sentinelInfo.isSymbolicLink() || fs.readFileSync(userDataSentinelPath, 'utf8') !== userDataSentinel) {
    throw new Error('The NSIS uninstall did not preserve the isolated user-data sentinel.');
  }
  process.stdout.write('User-data sentinel retained after uninstall.\n');
  process.stdout.write(uiOnly
    ? 'Isolated NSIS install, UI/project persistence launch, and uninstall passed; MCP was not tested.\n'
    : 'Isolated NSIS install, launch, and uninstall passed.\n');
} finally {
  if (path.dirname(profilePath) !== smokeRoot || !path.basename(profilePath).startsWith('threadpack-installer-smoke-')) {
    throw new Error('Refusing to clean an unexpected NSIS smoke directory.');
  }
  if (cleanupIsolatedInstall()) {
    fs.rmSync(profilePath, { recursive: true, force: true, maxRetries: 10, retryDelay: 250 });
  } else {
    process.stderr.write('NSIS smoke retained the isolated profile because app removal was not confirmed: ' + profilePath + '\n');
  }
}
