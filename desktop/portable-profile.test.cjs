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
  if (process.platform === 'win32') protectFixtureDirectory(fixtureDirectory);
  try { run(fixtureDirectory); }
  finally {
    assert.equal(path.dirname(path.resolve(fixtureDirectory)), fixtureRoot, 'Portable profile fixture cleanup must stay under its configured test root.');
    assert.ok(path.basename(fixtureDirectory).startsWith('threadpack-portable-profile-acl-'));
    fs.rmSync(fixtureDirectory, { recursive: true, force: true, maxRetries: 10, retryDelay: 250 });
  }
}

function runWindowsPowerShell(command, environment) {
  const systemRoot = process.env.SystemRoot || 'C:\\Windows';
  const powershellPath = path.join(systemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  return spawnSync(powershellPath, ['-NoLogo', '-NoProfile', '-NonInteractive', '-InputFormat', 'None', '-OutputFormat', 'Text',
    '-EncodedCommand', Buffer.from(command, 'utf16le').toString('base64')], {
    encoding: 'utf8', timeout: 20_000, windowsHide: true,
    env: { SystemRoot: systemRoot, PATH: process.env.PATH || '', ...environment },
  });
}

function assertWindowsPowerShellSucceeded(result) {
  assert.equal(result.error, undefined, result.stderr || result.error?.message);
  assert.equal(result.status, 0, result.stderr);
}

function protectFixtureDirectory(directoryPath) {
  const command = [
    "$ErrorActionPreference='Stop'",
    '$acl = Get-Acl -LiteralPath $env:THREADPACK_ACL_TEST_PATH',
    '$acl.SetAccessRuleProtection($true, $false)',
    'foreach ($rule in @($acl.Access)) { [void]$acl.RemoveAccessRuleSpecific($rule) }',
    '$currentSid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User',
    "$identities = @($currentSid, [System.Security.Principal.SecurityIdentifier]::new('S-1-5-18'), [System.Security.Principal.SecurityIdentifier]::new('S-1-5-32-544'))",
    '$inheritance = [System.Security.AccessControl.InheritanceFlags]::ContainerInherit -bor [System.Security.AccessControl.InheritanceFlags]::ObjectInherit',
    'foreach ($identity in $identities) { $rule = [System.Security.AccessControl.FileSystemAccessRule]::new($identity, [System.Security.AccessControl.FileSystemRights]::FullControl, $inheritance, [System.Security.AccessControl.PropagationFlags]::None, [System.Security.AccessControl.AccessControlType]::Allow); [void]$acl.AddAccessRule($rule) }',
    'Set-Acl -LiteralPath $env:THREADPACK_ACL_TEST_PATH -AclObject $acl',
  ].join('; ');
  assertWindowsPowerShellSucceeded(runWindowsPowerShell(command, { THREADPACK_ACL_TEST_PATH: directoryPath }));
}

function addEveryoneReadGrant(targetPath, { inheritToChildren = true } = {}) {
  const inheritanceFlags = inheritToChildren
    ? '[System.Security.AccessControl.InheritanceFlags]::ContainerInherit -bor [System.Security.AccessControl.InheritanceFlags]::ObjectInherit'
    : '[System.Security.AccessControl.InheritanceFlags]::None';
  const command = [
    "$ErrorActionPreference='Stop'",
    '$acl = Get-Acl -LiteralPath $env:THREADPACK_ACL_TEST_PATH',
    "$sid = [System.Security.Principal.SecurityIdentifier]::new('S-1-1-0')",
    `$rule = [System.Security.AccessControl.FileSystemAccessRule]::new($sid, [System.Security.AccessControl.FileSystemRights]::ReadAndExecute, ${inheritanceFlags}, [System.Security.AccessControl.PropagationFlags]::None, [System.Security.AccessControl.AccessControlType]::Allow)`,
    '[void]$acl.AddAccessRule($rule)',
    'Set-Acl -LiteralPath $env:THREADPACK_ACL_TEST_PATH -AclObject $acl',
  ].join('; ');
  assertWindowsPowerShellSucceeded(runWindowsPowerShell(command, { THREADPACK_ACL_TEST_PATH: targetPath }));
}

function addPortableCapabilityGrant(targetPath, capabilitySid = 'S-1-15-3-1024-395641907-2340533657-1796656376-1949871151-3167452726-3934347287-2361051074-3061173417', rights = 'Modify') {
  const command = [
    "$ErrorActionPreference='Stop'",
    '$acl = Get-Acl -LiteralPath $env:THREADPACK_ACL_TEST_PATH',
    '$sid = [System.Security.Principal.SecurityIdentifier]::new($env:THREADPACK_ACL_CAPABILITY_SID)',
    '$inheritance = [System.Security.AccessControl.InheritanceFlags]::ContainerInherit -bor [System.Security.AccessControl.InheritanceFlags]::ObjectInherit',
    '$fileSystemRights = [System.Enum]::Parse([System.Security.AccessControl.FileSystemRights], $env:THREADPACK_ACL_CAPABILITY_RIGHTS)',
    '$rule = [System.Security.AccessControl.FileSystemAccessRule]::new($sid, $fileSystemRights, $inheritance, [System.Security.AccessControl.PropagationFlags]::None, [System.Security.AccessControl.AccessControlType]::Allow)',
    '[void]$acl.AddAccessRule($rule)',
    'Set-Acl -LiteralPath $env:THREADPACK_ACL_TEST_PATH -AclObject $acl',
  ].join('; ');
  assertWindowsPowerShellSucceeded(runWindowsPowerShell(command, {
    THREADPACK_ACL_TEST_PATH: targetPath,
    THREADPACK_ACL_CAPABILITY_SID: capabilitySid,
    THREADPACK_ACL_CAPABILITY_RIGHTS: rights,
  }));
}

function readWindowsAclSddl(targetPath) {
  const command = [
    "$ErrorActionPreference='Stop'",
    '$acl = Get-Acl -LiteralPath $env:THREADPACK_ACL_TEST_PATH',
    '[Console]::Out.WriteLine($acl.Sddl)',
  ].join('; ');
  const result = runWindowsPowerShell(command, { THREADPACK_ACL_TEST_PATH: targetPath });
  assertWindowsPowerShellSucceeded(result);
  return result.stdout.trim();
}

function createDirectoryJunction(junctionPath, targetPath) {
  const command = [
    "$ErrorActionPreference='Stop'",
    'New-Item -ItemType Junction -Path $env:THREADPACK_JUNCTION_PATH -Target $env:THREADPACK_JUNCTION_TARGET | Out-Null',
  ].join('; ');
  assertWindowsPowerShellSucceeded(runWindowsPowerShell(command, {
    THREADPACK_JUNCTION_PATH: junctionPath,
    THREADPACK_JUNCTION_TARGET: targetPath,
  }));
}

test('single-file portable profile follows the packaged executable directory', { skip: process.platform !== 'win32' }, () => {
  withPortableProfileFixture(fixtureDirectory => {
    const executableDirectory = path.join(fixtureDirectory, 'portable-smoke');
    fs.mkdirSync(executableDirectory);
    protectFixtureDirectory(executableDirectory);
    const portableExecutableFile = path.join(executableDirectory, 'ThreadPack.exe');
    assert.equal(resolvePortableProfilePath({
      isPackaged: true, env: { PORTABLE_EXECUTABLE_FILE: portableExecutableFile, PORTABLE_EXECUTABLE_DIR: executableDirectory }, args: [],
    }), path.join(executableDirectory, 'data'));
  });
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
    const freshDirectory = path.join(fixtureDirectory, 'fresh');
    fs.mkdirSync(freshDirectory);
    const freshData = path.join(freshDirectory, 'data');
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

test('secure portable data root rejects an explicit Everyone grant on a nested directory and preserves the sentinel', { skip: process.platform !== 'win32' }, () => {
  withPortableProfileFixture(fixtureDirectory => {
    const dataDirectory = path.join(fixtureDirectory, 'data');
    protectPortableProfileDirectory(dataDirectory);
    const sentinelPath = path.join(dataDirectory, 'sentinel.json');
    fs.writeFileSync(sentinelPath, '{"marker":"nested-directory"}\n', { flag: 'wx' });
    const nestedDirectory = path.join(dataDirectory, 'nested');
    fs.mkdirSync(nestedDirectory);
    addEveryoneReadGrant(nestedDirectory);

    assert.throws(() => protectPortableProfileDirectory(dataDirectory), /permissions could not be secured/);
    assert.equal(fs.readFileSync(sentinelPath, 'utf8'), '{"marker":"nested-directory"}\n');
  });
});

test('portable profile preserves scoped Chromium capability grants and inherited descendants', { skip: process.platform !== 'win32' }, () => {
  withPortableProfileFixture(fixtureDirectory => {
    const dataDirectory = path.join(fixtureDirectory, 'data');
    protectPortableProfileDirectory(dataDirectory);
    const allowedDirectories = ['Cache', 'Network', 'Shared Dictionary'];
    const sentinels = [];
    const descriptors = new Map();

    for (const name of allowedDirectories) {
      const chromiumDirectory = path.join(dataDirectory, name);
      fs.mkdirSync(chromiumDirectory);
      addPortableCapabilityGrant(chromiumDirectory);
      const inheritedDirectory = path.join(chromiumDirectory, 'nested');
      fs.mkdirSync(inheritedDirectory);
      const sentinelPath = path.join(inheritedDirectory, 'sentinel.txt');
      fs.writeFileSync(sentinelPath, name, { flag: 'wx' });
      sentinels.push([sentinelPath, name]);
      descriptors.set(chromiumDirectory, readWindowsAclSddl(chromiumDirectory));
      descriptors.set(inheritedDirectory, readWindowsAclSddl(inheritedDirectory));
    }

    assert.equal(protectPortableProfileDirectory(dataDirectory), dataDirectory);
    for (const [directoryPath, descriptor] of descriptors) assert.equal(readWindowsAclSddl(directoryPath), descriptor);
    for (const [sentinelPath, content] of sentinels) assert.equal(fs.readFileSync(sentinelPath, 'utf8'), content);
  });
});

test('portable profile rejects capability grants outside exact Chromium directories and explicit nested grants', { skip: process.platform !== 'win32' }, () => {
  withPortableProfileFixture(fixtureDirectory => {
    const dataDirectory = path.join(fixtureDirectory, 'data');
    protectPortableProfileDirectory(dataDirectory);
    const cacheDirectory = path.join(dataDirectory, 'Cache');
    fs.mkdirSync(cacheDirectory);
    addPortableCapabilityGrant(cacheDirectory);
    const cacheNestedDirectory = path.join(cacheDirectory, 'nested');
    fs.mkdirSync(cacheNestedDirectory);
    addPortableCapabilityGrant(cacheNestedDirectory, 'S-1-15-3-1024-222222222-333333333');
    const protectedDirectory = path.join(dataDirectory, 'private');
    fs.mkdirSync(protectedDirectory);
    addPortableCapabilityGrant(protectedDirectory);
    const sentinelPath = path.join(dataDirectory, 'sentinel.json');
    fs.writeFileSync(sentinelPath, '{"marker":"keep"}\n', { flag: 'wx' });

    assert.throws(() => protectPortableProfileDirectory(dataDirectory), /permissions could not be secured/);
    assert.equal(fs.readFileSync(sentinelPath, 'utf8'), '{"marker":"keep"}\n');
  });
});

test('portable profile rejects broad or unrecognized capability grants inside Chromium directories', { skip: process.platform !== 'win32' }, () => {
  for (const [name, sid, rights] of [
    ['broad-rights', 'S-1-15-3-1024-395641907-2340533657-1796656376-1949871151-3167452726-3934347287-2361051074-3061173417', 'FullControl'],
    ['unrecognized-sid', 'S-1-15-3-1024-123456789-987654321', 'Modify'],
  ]) {
    withPortableProfileFixture(fixtureDirectory => {
      const dataDirectory = path.join(fixtureDirectory, 'data');
      protectPortableProfileDirectory(dataDirectory);
      const cacheDirectory = path.join(dataDirectory, 'Cache');
      fs.mkdirSync(cacheDirectory);
      addPortableCapabilityGrant(cacheDirectory, sid, rights);

      assert.throws(() => protectPortableProfileDirectory(dataDirectory), /permissions could not be secured/, name);
    });
  }
});

test('secure portable data root rejects an explicit Everyone grant on a nested file and preserves the sentinel', { skip: process.platform !== 'win32' }, () => {
  withPortableProfileFixture(fixtureDirectory => {
    const dataDirectory = path.join(fixtureDirectory, 'data');
    protectPortableProfileDirectory(dataDirectory);
    const sentinelPath = path.join(dataDirectory, 'sentinel.json');
    fs.writeFileSync(sentinelPath, '{"marker":"nested-file"}\n', { flag: 'wx' });
    const nestedDirectory = path.join(dataDirectory, 'nested');
    fs.mkdirSync(nestedDirectory);
    const nestedFile = path.join(nestedDirectory, 'explicit-everyone.txt');
    fs.writeFileSync(nestedFile, 'explicit grant\n', { flag: 'wx' });
    addEveryoneReadGrant(nestedFile, { inheritToChildren: false });

    assert.throws(() => protectPortableProfileDirectory(dataDirectory), /permissions could not be secured/);
    assert.equal(fs.readFileSync(sentinelPath, 'utf8'), '{"marker":"nested-file"}\n');
  });
});

test('portable data containing a directory junction is rejected and preserves the sentinel', { skip: process.platform !== 'win32' }, () => {
  withPortableProfileFixture(fixtureDirectory => {
    const dataDirectory = path.join(fixtureDirectory, 'data');
    protectPortableProfileDirectory(dataDirectory);
    const sentinelPath = path.join(dataDirectory, 'sentinel.json');
    fs.writeFileSync(sentinelPath, '{"marker":"junction"}\n', { flag: 'wx' });
    const junctionTarget = path.join(fixtureDirectory, 'junction-target');
    fs.mkdirSync(junctionTarget);
    fs.writeFileSync(path.join(junctionTarget, 'outside-data.txt'), 'target\n', { flag: 'wx' });
    const junctionPath = path.join(dataDirectory, 'linked-target');
    createDirectoryJunction(junctionPath, junctionTarget);

    assert.throws(() => protectPortableProfileDirectory(dataDirectory), /permissions could not be secured/);
    assert.equal(fs.readFileSync(sentinelPath, 'utf8'), '{"marker":"junction"}\n');
  });
});
