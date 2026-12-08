const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const profilePath = fs.mkdtempSync(path.join(os.tmpdir(), 'threadpack-desktop-smoke-'));
const electronPath = require('electron');
const result = spawnSync(electronPath, [path.join(__dirname, 'main.cjs')], {
  encoding: 'utf8',
  env: {
    ...process.env,
    THREADPACK_DESKTOP_PROFILE: profilePath,
    THREADPACK_DESKTOP_SMOKE: '1',
  },
  timeout: 30000,
});

if (result.stdout) process.stdout.write(result.stdout);
if (result.stderr) process.stderr.write(result.stderr);
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
