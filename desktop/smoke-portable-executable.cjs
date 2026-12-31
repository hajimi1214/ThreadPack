const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const {
  appendPortableSmokeOutput,
  cleanupPortableSmokeDirectory,
  readPortableSmokeLog,
  writePortableSmokeDiagnostics,
} = require('./portable-smoke-diagnostics.cjs');

if (process.platform !== 'win32') throw new Error('The single-file Windows portable smoke requires Windows.');
const sourceExecutable = path.resolve(process.argv[2] || '');
const smokeRoot = path.resolve(process.env.THREADPACK_DESKTOP_SMOKE_ROOT || os.tmpdir());
const smokeRootInfo = fs.lstatSync(smokeRoot, { throwIfNoEntry: false });
if (!smokeRootInfo?.isDirectory() || smokeRootInfo.isSymbolicLink()) throw new Error('THREADPACK_DESKTOP_SMOKE_ROOT must be a regular directory.');
if (!fs.existsSync(sourceExecutable) || !fs.lstatSync(sourceExecutable).isFile() || path.extname(sourceExecutable).toLowerCase() !== '.exe') {
  throw new Error('Pass the single-file Windows portable executable.');
}

const portableDirectory = fs.mkdtempSync(path.join(smokeRoot, 'threadpack-single-file-portable-smoke-'));
const portableTempDirectory = fs.mkdtempSync(path.join(smokeRoot, 'threadpack-single-file-portable-temp-'));
const portableExecutable = path.join(portableDirectory, 'ThreadPack.exe');
const portableDataDirectory = path.join(portableDirectory, 'data');
const sourceHash = createHash('sha256').update(fs.readFileSync(sourceExecutable)).digest('hex');
let portableDirectoryProtected = false;
let smokeStage = 'initializing';
let smokeDiagnosticsWriteCode = null;
const smokeRuns = [];

function setSmokeStage(stage) {
  smokeStage = stage;
  if (portableDirectoryProtected) persistSmokeDiagnostics();
}

function persistSmokeDiagnostics(outcome = { status: 'failed', code: 'IN_PROGRESS' }) {
  const result = writePortableSmokeDiagnostics(portableDirectory, {
    stage: smokeStage, executableSha256: sourceHash, runs: smokeRuns, outcome,
  });
  if (!result.written) smokeDiagnosticsWriteCode = result.code;
  return result;
}

function protectPortableSmokeDirectory(directoryPath) {
  const command = [
    "$ErrorActionPreference='Stop'",
    '$target = [System.IO.Path]::GetFullPath($env:THREADPACK_PORTABLE_SMOKE_DIRECTORY_PATH)',
    '$item = Get-Item -LiteralPath $target -Force',
    "if (-not $item.PSIsContainer -or ($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) { throw 'unsafe-smoke-directory' }",
    "if (@(Get-ChildItem -LiteralPath $target -Force).Count -ne 0) { throw 'nonempty-smoke-directory' }",
    '$currentSid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value',
    "$allowedSids = @($currentSid, 'S-1-5-18', 'S-1-5-32-544')",
    '$acl = Get-Acl -LiteralPath $target',
    '$acl.SetAccessRuleProtection($true, $false)',
    'foreach ($rule in @($acl.Access)) { [void]$acl.RemoveAccessRuleSpecific($rule) }',
    '$inheritance = [System.Security.AccessControl.InheritanceFlags]::ContainerInherit -bor [System.Security.AccessControl.InheritanceFlags]::ObjectInherit',
    'foreach ($sidValue in $allowedSids) { $sid = [System.Security.Principal.SecurityIdentifier]::new($sidValue); $rule = [System.Security.AccessControl.FileSystemAccessRule]::new($sid, [System.Security.AccessControl.FileSystemRights]::FullControl, $inheritance, [System.Security.AccessControl.PropagationFlags]::None, [System.Security.AccessControl.AccessControlType]::Allow); [void]$acl.AddAccessRule($rule) }',
    'Set-Acl -LiteralPath $target -AclObject $acl',
    '$verified = Get-Acl -LiteralPath $target',
    "if (-not $verified.AreAccessRulesProtected -or $verified.GetOwner([System.Security.Principal.SecurityIdentifier]).Value -ne $currentSid) { throw 'acl-boundary' }",
    '$rightsBySid = @{}',
    "foreach ($rule in $verified.Access) { $sidValue = $rule.IdentityReference.Translate([System.Security.Principal.SecurityIdentifier]).Value; if ($rule.AccessControlType -eq [System.Security.AccessControl.AccessControlType]::Deny -or $rule.AccessControlType -eq [System.Security.AccessControl.AccessControlType]::Allow -and $sidValue -notin $allowedSids) { throw 'acl-grant' }; if ($rule.AccessControlType -eq [System.Security.AccessControl.AccessControlType]::Allow) { $rightsBySid[$sidValue] = [int]$rightsBySid[$sidValue] -bor [int]$rule.FileSystemRights } }",
    '$fullControl = [int][System.Security.AccessControl.FileSystemRights]::FullControl',
    "foreach ($sidValue in $allowedSids) { if ((([int]$rightsBySid[$sidValue]) -band $fullControl) -ne $fullControl) { throw 'acl-missing' } }",
    "[Console]::Out.WriteLine('SECURED')",
  ].join('; ');
  const systemRoot = process.env.SystemRoot || 'C:\\Windows';
  const powershellPath = path.join(systemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const result = spawnSync(powershellPath, ['-NoLogo', '-NoProfile', '-NonInteractive', '-InputFormat', 'None', '-OutputFormat', 'Text',
    '-EncodedCommand', Buffer.from(command, 'utf16le').toString('base64')], {
    encoding: 'utf8', timeout: 20_000, windowsHide: true,
    env: { SystemRoot: systemRoot, PATH: process.env.PATH || '', THREADPACK_PORTABLE_SMOKE_DIRECTORY_PATH: directoryPath },
  });
  if (result.error || result.status !== 0 || result.stdout?.trim() !== 'SECURED') {
    throw new Error('The isolated single-file Portable smoke directory ACL could not be secured.');
  }
}

function runPortableSmoke(resultName) {
  const resultPath = path.join(portableDirectory, resultName);
  const electronLogPath = path.join(portableDirectory, resultName.replace(/\.json$/i, '.electron.log'));
  const appTracePath = path.join(portableDirectory, 'smoke-app-trace.jsonl');
  const smokeEnvironment = {
    ...process.env,
    TEMP: portableTempDirectory,
    TMP: portableTempDirectory,
    THREADPACK_DESKTOP_SMOKE: '1',
    THREADPACK_DESKTOP_SMOKE_RESULT: resultPath,
    THREADPACK_DESKTOP_SMOKE_TRACE: appTracePath,
  };
  delete smokeEnvironment.PORTABLE_EXECUTABLE_FILE;
  delete smokeEnvironment.PORTABLE_EXECUTABLE_DIR;
  return new Promise((resolve, reject) => {
    const run = { name: resultName, exitCode: null, signal: null, timedOut: false, processClosed: false,
      spawnErrorCode: null, stdout: '', stderr: '', electronLog: '', appTrace: '' };
    smokeRuns.push(run);
    const child = spawn(portableExecutable, ['--enable-logging=file', '--log-file=' + electronLogPath], { windowsHide: true, env: smokeEnvironment,
      stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let settled = false;
    let closeWaitTimer;
    let timeoutError;
    const appendOutput = (current, chunk) => (current + chunk.toString('utf8')).slice(-256 * 1024);
    const timer = setTimeout(() => {
      timedOut = true;
      run.timedOut = true;
      const killer = spawnSync(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'taskkill.exe'),
        ['/PID', String(child.pid), '/T', '/F'], { encoding: 'utf8', timeout: 10_000, windowsHide: true });
      if (killer.stdout) stderr += '\n' + killer.stdout;
      if (killer.stderr) stderr += '\n' + killer.stderr;
      run.stderr = appendPortableSmokeOutput('', stderr);
      persistSmokeDiagnostics({ status: 'failed', code: 'ETIMEDOUT' });
      if (!settled) {
        timeoutError = Object.assign(new Error('Single-file portable app smoke timed out after 120000ms; bounded diagnostics remain at ' + portableDirectory),
          { code: 'ETIMEDOUT' });
        closeWaitTimer = setTimeout(() => {
          if (!settled) {
            settled = true;
            reject(timeoutError);
          }
        }, 10_000);
      }
    }, 120_000);
    child.stdout.on('data', chunk => { stdout = appendPortableSmokeOutput(stdout, chunk); run.stdout = stdout; });
    child.stderr.on('data', chunk => { stderr = appendPortableSmokeOutput(stderr, chunk); run.stderr = stderr; });
    child.once('error', error => {
      clearTimeout(timer);
      run.processClosed = true;
      run.spawnErrorCode = typeof error.code === 'string' ? error.code : error.name;
      persistSmokeDiagnostics({ status: 'failed', code: run.spawnErrorCode });
      if (!settled) { settled = true; reject(error); }
    });
    child.once('close', (status, signal) => {
      clearTimeout(timer);
      if (closeWaitTimer) clearTimeout(closeWaitTimer);
      run.processClosed = true;
      run.exitCode = Number.isSafeInteger(status) ? status : null;
      run.signal = signal;
      run.stdout = stdout;
      run.stderr = stderr;
      const electronLog = readPortableSmokeLog(electronLogPath);
      run.electronLog = electronLog.text;
      const appTrace = readPortableSmokeLog(appTracePath);
      run.appTrace = appTrace.text;
      if (electronLog.code) run.spawnErrorCode = electronLog.code;
      persistSmokeDiagnostics({ status: 'failed', code: timedOut ? 'ETIMEDOUT' : 'PROCESS_CLOSED' });
      if (stdout) process.stdout.write(stdout);
      if (stderr) process.stderr.write(stderr);
      if (timedOut) {
        if (!settled) {
          settled = true;
          reject(timeoutError);
        }
        return;
      }
      if (settled) return;
      settled = true;
      if (status !== 0) {
        reject(new Error('Single-file portable app smoke exited with ' + (status ?? 'no status')
          + (signal ? ' (' + signal + ')' : '') + '. Diagnostics remain at ' + portableDirectory));
        return;
      }
      const resultInfo = fs.lstatSync(resultPath, { throwIfNoEntry: false });
      if (!resultInfo?.isFile() || resultInfo.isSymbolicLink()) {
        reject(new Error('The packaged portable app did not write its smoke result. Diagnostics remain at ' + portableDirectory));
        return;
      }
      try { resolve(JSON.parse(fs.readFileSync(resultPath, 'utf8'))); }
      catch (error) { reject(error); }
    });
  });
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

async function main() {
let smokePassed = false;
try {
  setSmokeStage('protecting-directory');
  protectPortableSmokeDirectory(portableDirectory);
  portableDirectoryProtected = true;
  setSmokeStage('copying-executable');
  fs.copyFileSync(sourceExecutable, portableExecutable, fs.constants.COPYFILE_EXCL);
  const copiedHash = createHash('sha256').update(fs.readFileSync(portableExecutable)).digest('hex');
  if (copiedHash !== sourceHash) throw new Error('The isolated portable executable copy failed hash verification.');

  setSmokeStage('first-launch');
  const first = await runPortableSmoke('single-file-portable-first.json');
  setSmokeStage('first-result-validation');
  if (first.portableProfilePath !== portableDataDirectory
    || first.coreOperation?.projectCreated !== true || first.coreOperation?.projectPersisted !== true
    || first.coreOperation?.mcpLaunchConfiguration !== null) {
    throw new Error('The single-file Portable did not create its project under the adjacent data directory or preserve its no-MCP boundary.');
  }
  setSmokeStage('second-launch');
  const second = await runPortableSmoke('single-file-portable-second.json');
  setSmokeStage('second-result-validation');
  if (second.portableProfilePath !== portableDataDirectory
    || second.coreOperation?.projectCreated !== false || second.coreOperation?.projectRestored !== true
    || second.coreOperation?.projectPersisted !== true
    || second.coreOperation?.projectId !== first.coreOperation.projectId) {
    throw new Error('The single-file Portable did not restore the same project from its adjacent data directory.');
  }
  setSmokeStage('data-acl-validation');
  const dataInfo = fs.lstatSync(portableDataDirectory, { throwIfNoEntry: false });
  if (!dataInfo?.isDirectory() || dataInfo.isSymbolicLink()) throw new Error('The single-file Portable data path is not a regular adjacent directory.');
  assertPortableDataAcl();
  persistSmokeDiagnostics({ status: 'passed', code: null });
  process.stdout.write('Single-file Portable stored and restored its project under the adjacent data directory, verified its protected ACL, and exposed no desktop MCP.\n');
  smokePassed = true;
} catch (error) {
  const code = typeof error?.code === 'string' ? error.code : error?.name || 'Error';
  const diagnostics = portableDirectoryProtected
    ? persistSmokeDiagnostics({ status: 'failed', code }) : { written: false, code: 'directory-not-secured' };
  process.stderr.write('Single-file Portable smoke failed; ' + (diagnostics.written
    ? 'protected diagnostics saved at ' + diagnostics.path
    : 'protected diagnostics unavailable (' + (smokeDiagnosticsWriteCode || diagnostics.code) + ')') + '\n');
  throw error;
} finally {
  if (smokeRuns.every(run => run.processClosed)) {
    const preservedFiles = smokePassed || !portableDirectoryProtected ? [] : ['smoke-diagnostics.json'];
    const directoryCleanup = cleanupPortableSmokeDirectory(portableDirectory, {
      rootPath: smokeRoot,
      expectedPrefix: 'threadpack-single-file-portable-smoke-',
      preserveFileNames: preservedFiles,
    });
    const tempCleanup = cleanupPortableSmokeDirectory(portableTempDirectory, {
      rootPath: smokeRoot,
      expectedPrefix: 'threadpack-single-file-portable-temp-',
    });
    if (!directoryCleanup.cleaned || !tempCleanup.cleaned) {
      process.stderr.write('Portable smoke workspace cleanup was incomplete ('
        + (directoryCleanup.code || tempCleanup.code || 'unknown') + ').\n');
    } else if (directoryCleanup.preservedFiles?.includes('smoke-diagnostics.json')) {
      process.stderr.write('Portable smoke retained only bounded diagnostics at '
        + path.join(portableDirectory, 'smoke-diagnostics.json') + '.\n');
    }
  } else {
    process.stderr.write('Portable smoke workspace retained because child process termination was not confirmed.\n');
  }
}
}

main().catch(error => {
  process.stderr.write('Single-file Portable smoke runner failed: ' + (error instanceof Error ? error.message : String(error)) + '\n');
  process.exitCode = 1;
});
