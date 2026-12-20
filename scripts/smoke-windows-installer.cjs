const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

if (process.platform !== 'win32') throw new Error('The NSIS installation smoke test requires Windows.');

const installerPath = path.resolve(process.argv[2] || '');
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
const installPath = path.join(profilePath, 'installed');
const installedExecutable = path.join(installPath, 'ThreadPack.exe');
const uninstaller = path.join(installPath, 'Uninstall ThreadPack.exe');
const smokeScript = path.resolve(__dirname, '..', 'desktop', 'smoke-installed.cjs');

function run(executable, args, label, timeout) {
  const result = spawnSync(executable, args, { encoding: 'utf8', timeout, windowsHide: true });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(label + ' exited with ' + (result.status ?? 'no status') + '.');
}

try {
  run(installerPath, ['/S', '/D=' + installPath], 'NSIS installer', 180_000);
  if (!fs.existsSync(installedExecutable) || !fs.statSync(installedExecutable).isFile()) {
    throw new Error('The NSIS installer did not place ThreadPack.exe at its isolated destination.');
  }
  process.stdout.write(`Installed files: ${fs.readdirSync(installPath).join(', ')}\n`);
  run(process.execPath, [smokeScript, installedExecutable, '--require-mcp'], 'Installed app startup smoke', 60_000);
  if (!fs.existsSync(uninstaller) || !fs.statSync(uninstaller).isFile()) {
    throw new Error('The NSIS installer did not create its expected uninstaller.');
  }
  run(uninstaller, ['/S', '_?=' + installPath], 'NSIS uninstaller', 180_000);
  const remaining = fs.existsSync(installPath) ? fs.readdirSync(installPath) : [];
  process.stdout.write(`Files remaining after uninstall: ${remaining.join(', ') || '(none)'}\n`);
  if (remaining.includes('ThreadPack.exe')) throw new Error('ThreadPack.exe remains after NSIS uninstall.');
  process.stdout.write('Isolated NSIS install, launch, and uninstall passed.\n');
} finally {
  if (path.dirname(profilePath) !== smokeRoot || !path.basename(profilePath).startsWith('threadpack-installer-smoke-')) {
    throw new Error('Refusing to clean an unexpected NSIS smoke directory.');
  }
  fs.rmSync(profilePath, { recursive: true, force: true, maxRetries: 10, retryDelay: 250 });
}
