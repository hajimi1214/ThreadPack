const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const applicationPath = path.resolve(process.argv[2] || '');
const applicationEntry = fs.existsSync(applicationPath) && fs.statSync(applicationPath).isDirectory()
  ? path.join(applicationPath, 'ThreadPack.exe') : applicationPath;

if (!fs.existsSync(applicationEntry) || !fs.statSync(applicationEntry).isFile() || path.extname(applicationEntry).toLowerCase() !== '.exe') {
  throw new Error('Pass the installed ThreadPack directory or a packaged Windows executable.');
}

const profilePath = fs.mkdtempSync(path.join(os.tmpdir(), 'threadpack-installed-smoke-'));
function runSmoke(resultPath, label) {
  const result = spawnSync(applicationEntry, [], {
    encoding: 'utf8',
    env: { ...process.env, THREADPACK_DESKTOP_PROFILE: profilePath, THREADPACK_DESKTOP_SMOKE: '1',
      THREADPACK_DESKTOP_SMOKE_RESULT: resultPath },
    timeout: 30000,
    windowsHide: true,
  });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(label + ' exited with ' + (result.status ?? 'no status') + '.');
  if (!fs.existsSync(resultPath)) throw new Error('Packaged application did not write its ' + label.toLowerCase() + ' result.');
  return JSON.parse(fs.readFileSync(resultPath, 'utf8'));
}

try {
  const observation = runSmoke(path.join(profilePath, 'smoke-result-first.json'), 'Initial installed application smoke');
  if (observation.url !== 'threadpack://app/index.html' || observation.rootChildren < 1
    || observation.secureContext !== true || observation.indexedDB !== true
    || observation.openFilePicker !== true || observation.saveFilePicker !== true
    || observation.management?.status !== 'available'
    || observation.management?.nativeSecretDeliveryAvailable !== true
    || observation.management?.runtimeValidated !== false
    || observation.coreOperation?.projectCreated !== true
    || observation.coreOperation?.projectPersisted !== true) {
    throw new Error('The installed application did not render the interface or persist the core project operation.');
  }
  const secondObservation = runSmoke(path.join(profilePath, 'smoke-result-second.json'), 'Restarted installed application smoke');
  if (secondObservation.coreOperation?.projectCreated !== false
    || secondObservation.coreOperation?.projectRestored !== true
    || secondObservation.coreOperation?.projectPersisted !== true
    || secondObservation.coreOperation?.projectId !== observation.coreOperation.projectId) {
    throw new Error('The installed application did not restore the project after restart.');
  }
  process.stdout.write('Packaged Electron host rendered the ThreadPack interface, created a project, and restored it after restart.\n');
} finally {
  const tempRoot = path.resolve(os.tmpdir());
  if (path.dirname(profilePath) !== tempRoot || !path.basename(profilePath).startsWith('threadpack-installed-smoke-')) {
    throw new Error('Refusing to clean an unexpected installed smoke profile path.');
  }
  fs.rmSync(profilePath, { recursive: true, force: true, maxRetries: 10, retryDelay: 250 });
}
