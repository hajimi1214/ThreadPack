const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');

if (process.platform !== 'win32') throw new Error('The single-file Windows portable smoke requires Windows.');
const sourceExecutable = path.resolve(process.argv[2] || '');
const smokeRoot = path.resolve(process.env.THREADPACK_DESKTOP_SMOKE_ROOT || os.tmpdir());
const smokeRootInfo = fs.lstatSync(smokeRoot, { throwIfNoEntry: false });
if (!smokeRootInfo?.isDirectory() || smokeRootInfo.isSymbolicLink()) throw new Error('THREADPACK_DESKTOP_SMOKE_ROOT must be a regular directory.');
if (!fs.existsSync(sourceExecutable) || !fs.lstatSync(sourceExecutable).isFile() || path.extname(sourceExecutable).toLowerCase() !== '.exe') {
  throw new Error('Pass the single-file Windows portable executable.');
}

const portableDirectory = fs.mkdtempSync(path.join(smokeRoot, 'threadpack-single-file-portable-smoke-'));
const portableExecutable = path.join(portableDirectory, 'ThreadPack.exe');
const portableDataDirectory = path.join(portableDirectory, 'data');
const sourceHash = createHash('sha256').update(fs.readFileSync(sourceExecutable)).digest('hex');

function runPortableSmoke(resultName) {
  const resultPath = path.join(portableDirectory, resultName);
  const smokeEnvironment = {
    ...process.env,
    THREADPACK_DESKTOP_SMOKE: '1',
    THREADPACK_DESKTOP_SMOKE_RESULT: resultPath,
  };
  delete smokeEnvironment.PORTABLE_EXECUTABLE_FILE;
  delete smokeEnvironment.PORTABLE_EXECUTABLE_DIR;
  const result = spawnSync(portableExecutable, [], {
    encoding: 'utf8',
    timeout: 120_000,
    windowsHide: true,
    env: smokeEnvironment,
  });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error('Single-file portable app smoke exited with ' + (result.status ?? 'no status') + '.');
  const resultInfo = fs.lstatSync(resultPath, { throwIfNoEntry: false });
  if (!resultInfo?.isFile() || resultInfo.isSymbolicLink()) throw new Error('The packaged portable app did not write its smoke result.');
  return JSON.parse(fs.readFileSync(resultPath, 'utf8'));
}

function assertPortableDataAcl() {
  const command = [
    "$ErrorActionPreference='Stop'",
    '$target = [System.IO.Path]::GetFullPath($env:THREADPACK_PORTABLE_DATA_PATH)',
    '$acl = Get-Acl -LiteralPath $target',
    '$currentSid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value',
    "$allowedSids = @($currentSid, 'S-1-5-18', 'S-1-5-32-544')",
    "if (-not $acl.AreAccessRulesProtected -or $acl.GetOwner([System.Security.Principal.SecurityIdentifier]).Value -ne $currentSid) { throw 'acl-boundary' }",
    '$rightsBySid = @{}',
    'foreach ($rule in $acl.Access) {',
    '  $sidValue = $rule.IdentityReference.Translate([System.Security.Principal.SecurityIdentifier]).Value',
    "  if ($rule.AccessControlType -eq [System.Security.AccessControl.AccessControlType]::Deny -or $rule.AccessControlType -eq [System.Security.AccessControl.AccessControlType]::Allow -and $sidValue -notin $allowedSids) { throw 'acl-grant' }",
    '  if ($rule.AccessControlType -eq [System.Security.AccessControl.AccessControlType]::Allow) { $rightsBySid[$sidValue] = [int]$rightsBySid[$sidValue] -bor [int]$rule.FileSystemRights }',
    '}',
    '$fullControl = [int][System.Security.AccessControl.FileSystemRights]::FullControl',
    "foreach ($sidValue in $allowedSids) { if ((([int]$rightsBySid[$sidValue]) -band $fullControl) -ne $fullControl) { throw 'acl-missing' } }",
    "[Console]::Out.WriteLine('SECURED')",
  ].join('; ');
  const systemRoot = process.env.SystemRoot || 'C:\\Windows';
  const powershellPath = path.join(systemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const result = spawnSync(powershellPath, ['-NoLogo', '-NoProfile', '-NonInteractive', '-InputFormat', 'None', '-OutputFormat', 'Text',
    '-EncodedCommand', Buffer.from(command, 'utf16le').toString('base64')], {
    encoding: 'utf8', timeout: 20_000, windowsHide: true,
    env: { SystemRoot: systemRoot, PATH: process.env.PATH || '', THREADPACK_PORTABLE_DATA_PATH: portableDataDirectory },
  });
  if (result.error || result.status !== 0 || result.stdout?.trim() !== 'SECURED') {
    throw new Error('The packaged single-file Portable data directory ACL is not protected.');
  }
}

try {
  fs.copyFileSync(sourceExecutable, portableExecutable, fs.constants.COPYFILE_EXCL);
  const copiedHash = createHash('sha256').update(fs.readFileSync(portableExecutable)).digest('hex');
  if (copiedHash !== sourceHash) throw new Error('The isolated portable executable copy failed hash verification.');

  const first = runPortableSmoke('single-file-portable-first.json');
  if (first.portableProfilePath !== portableDataDirectory
    || first.coreOperation?.projectCreated !== true || first.coreOperation?.projectPersisted !== true
    || first.coreOperation?.mcpLaunchConfiguration !== null) {
    throw new Error('The single-file Portable did not create its project under the adjacent data directory or preserve its no-MCP boundary.');
  }
  const second = runPortableSmoke('single-file-portable-second.json');
  if (second.portableProfilePath !== portableDataDirectory
    || second.coreOperation?.projectCreated !== false || second.coreOperation?.projectRestored !== true
    || second.coreOperation?.projectPersisted !== true
    || second.coreOperation?.projectId !== first.coreOperation.projectId) {
    throw new Error('The single-file Portable did not restore the same project from its adjacent data directory.');
  }
  const dataInfo = fs.lstatSync(portableDataDirectory, { throwIfNoEntry: false });
  if (!dataInfo?.isDirectory() || dataInfo.isSymbolicLink()) throw new Error('The single-file Portable data path is not a regular adjacent directory.');
  assertPortableDataAcl();
  process.stdout.write('Single-file Portable stored and restored its project under the adjacent data directory, verified its protected ACL, and exposed no desktop MCP.\n');
} finally {
  const resolvedDirectory = path.resolve(portableDirectory);
  const directoryInfo = fs.lstatSync(resolvedDirectory, { throwIfNoEntry: false });
  if (path.dirname(resolvedDirectory) !== smokeRoot || !path.basename(resolvedDirectory).startsWith('threadpack-single-file-portable-smoke-')
    || !directoryInfo?.isDirectory() || directoryInfo.isSymbolicLink()) {
    throw new Error('Refusing to clean an unexpected single-file Portable smoke directory.');
  }
  fs.rmSync(resolvedDirectory, { recursive: true, force: true, maxRetries: 10, retryDelay: 250 });
}
