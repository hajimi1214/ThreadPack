const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const test = require('node:test');
const { protectPortableProfileDirectory, resolvePortableProfilePath } = require('./portable-profile.cjs');

function withPortableProfileFixture(run) {
  const fixtureRoot = path.resolve(process.env.THREADPACK_PORTABLE_PROFILE_TEST_ROOT || os.tmpdir());
  fs.mkdirSync(fixtureRoot, { recursive: true });
  const fixtureDirectory = fs.mkdtempSync(path.join(fixtureRoot, 'threadpack-portable-profile-acl-'));
  try { run(fixtureDirectory); }
  finally {
    assert.equal(path.dirname(path.resolve(fixtureDirectory)), fixtureRoot, 'Portable profile fixture cleanup must stay under its configured test root.');
    assert.ok(path.basename(fixtureDirectory).startsWith('threadpack-portable-profile-acl-'));
    fs.rmSync(fixtureDirectory, { recursive: true, force: true, maxRetries: 10, retryDelay: 250 });
  }
}

function addEveryoneReadGrant(directoryPath) {
  const command = [
    "$ErrorActionPreference='Stop'",
    '$acl = Get-Acl -LiteralPath $env:THREADPACK_ACL_TEST_PATH',
    "$sid = [System.Security.Principal.SecurityIdentifier]::new('S-1-1-0')",
    '$rule = [System.Security.AccessControl.FileSystemAccessRule]::new($sid, [System.Security.AccessControl.FileSystemRights]::ReadAndExecute, [System.Security.AccessControl.InheritanceFlags]::ContainerInherit -bor [System.Security.AccessControl.InheritanceFlags]::ObjectInherit, [System.Security.AccessControl.PropagationFlags]::None, [System.Security.AccessControl.AccessControlType]::Allow)',
    '[void]$acl.AddAccessRule($rule)',
    'Set-Acl -LiteralPath $env:THREADPACK_ACL_TEST_PATH -AclObject $acl',
  ].join('; ');
  const systemRoot = process.env.SystemRoot || 'C:\Windows';
  const powershellPath = path.join(systemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const result = spawnSync(powershellPath, ['-NoLogo', '-NoProfile', '-NonInteractive', '-InputFormat', 'None', '-OutputFormat', 'Text',
    '-EncodedCommand', Buffer.from(command, 'utf16le').toString('base64')], {
    encoding: 'utf8', timeout: 20_000, windowsHide: true,
    env: { SystemRoot: systemRoot, PATH: process.env.PATH || '', THREADPACK_ACL_TEST_PATH: directoryPath },
  });
  assert.equal(result.error, undefined, result.stderr);
  assert.equal(result.status, 0, result.stderr);
}

test('single-file portable profile follows the packaged executable directory', () => {
  const executableDirectory = path.resolve(process.cwd(), 'portable-smoke');
  const portableExecutableFile = path.join(executableDirectory, 'ThreadPack.exe');
  assert.equal(resolvePortableProfilePath({
    isPackaged: true, env: { PORTABLE_EXECUTABLE_FILE: portableExecutableFile, PORTABLE_EXECUTABLE_DIR: executableDirectory }, args: [],
  }), path.join(executableDirectory, 'data'));
});

test('portable profile environment must be absolute and match the executable directory', () => {
  const executableDirectory = path.resolve(process.cwd(), 'portable-smoke');
  const portableExecutableFile = path.join(executableDirectory, 'ThreadPack.exe');
  assert.throws(() => resolvePortableProfilePath({
    isPackaged: true, env: { PORTABLE_EXECUTABLE_FILE: 'ThreadPack.exe', PORTABLE_EXECUTABLE_DIR: executableDirectory }, args: [],
  }), /must be absolute/);
  assert.throws(() => resolvePortableProfilePath({
    isPackaged: true, env: { PORTABLE_EXECUTABLE_FILE: portableExecutableFile, PORTABLE_EXECUTABLE_DIR: path.dirname(executableDirectory) }, args: [],
  }), /does not match/);
});

test('directory portable launcher profile and standard app profile remain unchanged', () => {
  const executablePath = path.resolve(process.cwd(), 'bundle', 'ThreadPack.exe');
  assert.equal(resolvePortableProfilePath({
    isPackaged: true, env: { THREADPACK_PORTABLE_PROFILE: '1' }, args: [], executablePath,
  }), path.join(path.dirname(executablePath), 'data'));
  assert.equal(resolvePortableProfilePath({ isPackaged: true, env: {}, args: [], executablePath }), null);
  assert.throws(() => resolvePortableProfilePath({
    isPackaged: false, env: {}, args: ['--threadpack-portable-profile'], executablePath,
  }), /only in packaged builds/);
});

test('new single-file portable data directories are protected and an insecure existing data directory is preserved', { skip: process.platform !== 'win32' }, () => {
  withPortableProfileFixture(fixtureDirectory => {
    const freshData = path.join(fixtureDirectory, 'fresh', 'data');
    assert.equal(protectPortableProfileDirectory(freshData), freshData);
    assert.equal(fs.lstatSync(freshData).isDirectory(), true);
    fs.writeFileSync(path.join(freshData, 'project.jsonl'), '{"type":"project"}\n', { flag: 'wx' });
    assert.equal(protectPortableProfileDirectory(freshData), freshData);

    const existingData = path.join(fixtureDirectory, 'existing-data');
    fs.mkdirSync(existingData);
    const sentinelPath = path.join(existingData, 'project.jsonl');
    fs.writeFileSync(sentinelPath, '{"type":"project","marker":"retain"}\n', { flag: 'wx' });
    addEveryoneReadGrant(existingData);
    assert.throws(() => protectPortableProfileDirectory(existingData), /permissions could not be secured/);
    assert.equal(fs.readFileSync(sentinelPath, 'utf8'), '{"type":"project","marker":"retain"}\n');
  });
});
