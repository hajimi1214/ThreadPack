const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const installDirectory = path.resolve(process.argv[2] || '');
const appExecutable = path.join(installDirectory, 'ThreadPack.exe');

if (!path.isAbsolute(installDirectory) || !fs.existsSync(appExecutable)) {
  throw new Error('Pass the installed ThreadPack directory containing ThreadPack.exe.');
}

const profilePath = fs.mkdtempSync(path.join(os.tmpdir(), 'threadpack-installed-smoke-'));
try {
  const result = spawnSync(appExecutable, [], {
    encoding: 'utf8',
    env: { ...process.env, THREADPACK_DESKTOP_PROFILE: profilePath, THREADPACK_DESKTOP_SMOKE: '1' },
    timeout: 30000,
    windowsHide: true,
  });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`Installed application smoke exited with ${result.status ?? 'no status'}.`);
  const observation = JSON.parse(result.stdout.trim());
  if (observation.url !== 'threadpack://app/index.html' || observation.rootChildren < 1
    || observation.secureContext !== true || observation.indexedDB !== true) {
    throw new Error('The installed application did not render the ThreadPack interface.');
  }
  process.stdout.write('Installed Electron host rendered the ThreadPack interface.\n');
} finally {
  const tempRoot = path.resolve(os.tmpdir());
  if (path.dirname(profilePath) !== tempRoot || !path.basename(profilePath).startsWith('threadpack-installed-smoke-')) {
    throw new Error('Refusing to clean an unexpected installed smoke profile path.');
  }
  fs.rmSync(profilePath, { recursive: true, force: true });
}
