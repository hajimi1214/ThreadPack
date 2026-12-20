const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const smokeRoot = path.resolve(process.env.THREADPACK_DESKTOP_SMOKE_ROOT || os.tmpdir());
const smokeRootInfo = fs.lstatSync(smokeRoot, { throwIfNoEntry: false });
if (!smokeRootInfo?.isDirectory() || smokeRootInfo.isSymbolicLink()) {
  throw new Error('THREADPACK_DESKTOP_SMOKE_ROOT must be an existing regular directory.');
}
const profilePath = fs.mkdtempSync(path.join(smokeRoot, 'threadpack-desktop-smoke-'));
try {
  const electronPath = require('electron');
  const result = spawnSync(electronPath, [path.join(__dirname, 'main.cjs')], {
    encoding: 'utf8',
    env: { ...process.env, THREADPACK_DESKTOP_PROFILE: profilePath, THREADPACK_DESKTOP_SMOKE: '1' },
    timeout: 30000,
    windowsHide: true,
  });

  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally {
  if (path.dirname(profilePath) !== smokeRoot || !path.basename(profilePath).startsWith('threadpack-desktop-smoke-')) {
    throw new Error('Refusing to clean an unexpected desktop smoke profile path');
  }
  fs.rmSync(profilePath, { recursive: true, force: true });
}
