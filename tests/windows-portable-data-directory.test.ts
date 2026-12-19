import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { test } from 'node:test';

test('Windows portable install keeps its protected browser data directory through upgrade and uninstall', { skip: process.platform !== 'win32' }, async () => {
  const root = await mkdtemp(join(process.env.THREADPACK_TEST_TEMP ?? tmpdir(), 'threadpack-portable-data-'));
  const packageDirectory = join(root, 'package');
  const installDirectory = join(root, 'installed');
  const dataDirectory = join(root, 'project-data');
  const launcherScript = resolve('scripts/windows/Launch-ThreadPack-Desktop.ps1');
  const powershellPath = join(process.env.SystemRoot ?? 'C:\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const payloads = new Map<string, string>([
    ['ThreadPack-1.7.1.html', '<!doctype html><title>ThreadPack test</title>'],
    ['threadpack.cmd', '@echo off\r\nexit /b 0\r\n'],
    ['Launch-ThreadPack-Desktop.cmd', '@echo off\r\nexit /b 0\r\n'],
    ['Launch-ThreadPack-Desktop.ps1', await readFile(launcherScript, 'utf8')],
    ['node.exe', 'runtime-payload'],
  ]);

  try {
    await mkdir(packageDirectory);
    for (const [name, contents] of payloads) await writeFile(join(packageDirectory, name), contents, 'utf8');
    const files = Object.fromEntries([...payloads].map(([name, contents]) => [name, {
      bytes: Buffer.byteLength(contents), sha256: createHash('sha256').update(contents).digest('hex'),
    }]));
    const manifest = {
      format: 'threadpack_windows_portable', version: '1.7.1', runtimeIncluded: true, runtimeFile: 'node.exe',
      appLauncher: 'Launch-ThreadPack-Desktop.cmd', cliLauncher: 'threadpack.cmd', webEntry: 'ThreadPack-1.7.1.html', files,
    };
    const manifestContents = JSON.stringify(manifest, null, 2) + '\n';
    await writeFile(join(packageDirectory, 'PORTABLE-MANIFEST.json'), manifestContents, 'utf8');
    const checksums = [...payloads].map(([name, contents]) => createHash('sha256').update(contents).digest('hex') + '  ' + name);
    checksums.push(createHash('sha256').update(manifestContents).digest('hex') + '  PORTABLE-MANIFEST.json');
    await writeFile(join(packageDirectory, 'SHA256SUMS.txt'), checksums.join('\n') + '\n', 'utf8');
    const installer = resolve('scripts/windows/Install-ThreadPack.ps1');
    const uninstaller = resolve('scripts/windows/Uninstall-ThreadPack.ps1');
    await writeFile(join(packageDirectory, 'Install-ThreadPack.ps1'), await readFile(installer, 'utf8'), 'utf8');
    await writeFile(join(packageDirectory, 'Uninstall-ThreadPack.ps1'), await readFile(uninstaller, 'utf8'), 'utf8');

    const environment = { ...process.env, TEMP: root, TMP: root };
    const packageInstaller = join(packageDirectory, 'Install-ThreadPack.ps1');
    const packageUninstaller = join(packageDirectory, 'Uninstall-ThreadPack.ps1');
    execFileSync(powershellPath, ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', packageInstaller,
      '-InstallDirectory', installDirectory, '-DataDirectory', dataDirectory, '-NoShortcuts'], { encoding: 'utf8', windowsHide: true, env: environment });

    const markerContents = (await readFile(join(installDirectory, '.threadpack-install.json'), 'utf8')).replace(/^﻿/, '');
    const marker = JSON.parse(markerContents) as { browserDataDirectory?: string };
    assert.equal(marker.browserDataDirectory, dataDirectory);
    const initialized = execFileSync(powershellPath, ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
      '-File', join(installDirectory, 'Launch-ThreadPack-Desktop.ps1'), '-InitializeProfile'], {
      encoding: 'utf8', windowsHide: true, env: environment,
    });
    assert.deepEqual(JSON.parse(initialized.trim()), { status: 'ready', directoryProtected: true });

    const aclScript = [
      '$ErrorActionPreference = "Stop"',
      '$acl = [System.IO.Directory]::GetAccessControl($env:THREADPACK_PROFILE_PATH)',
      '$owner = $acl.GetOwner([System.Security.Principal.SecurityIdentifier]).Value',
      '$current = [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value',
      '$allowed = @($current, "S-1-5-18", "S-1-5-32-544")',
      '$unexpected = @($acl.Access | Where-Object { $_.AccessControlType -eq [System.Security.AccessControl.AccessControlType]::Allow -and $_.IdentityReference.Translate([System.Security.Principal.SecurityIdentifier]).Value -notin $allowed })',
      'ConvertTo-Json -Compress @{ protected = $acl.AreAccessRulesProtected; ownerMatches = ($owner -eq $current); unexpectedAllowRules = $unexpected.Count }',
    ].join('; ');
    const aclOutput = execFileSync(powershellPath, ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand',
      Buffer.from(aclScript, 'utf16le').toString('base64')], {
      encoding: 'utf8', windowsHide: true, env: { ...environment, THREADPACK_PROFILE_PATH: dataDirectory },
    });
    assert.deepEqual(JSON.parse(aclOutput.trim()), { protected: true, ownerMatches: true, unexpectedAllowRules: 0 });

    const fakeFirefoxProgramFiles = join(root, 'firefox-program-files');
    const fakeFirefoxLocalData = join(root, 'firefox-local-data');
    const fakeFirefoxPathDirectory = join(root, 'firefox-path');
    const fakeFirefoxPath = join(fakeFirefoxProgramFiles, 'Mozilla Firefox', 'firefox.exe');
    const fakeBravePath = join(fakeFirefoxProgramFiles, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe');
    await mkdir(join(fakeFirefoxProgramFiles, 'Mozilla Firefox'), { recursive: true });
    await mkdir(join(fakeFirefoxProgramFiles, 'BraveSoftware', 'Brave-Browser', 'Application'), { recursive: true });
    await mkdir(fakeFirefoxLocalData, { recursive: true });
    await mkdir(fakeFirefoxPathDirectory, { recursive: true });
    await writeFile(fakeFirefoxPath, 'firefox detection fixture', 'utf8');
    await writeFile(fakeBravePath, 'brave detection fixture', 'utf8');
    const firefoxCheckScript = [
      "$ErrorActionPreference = 'Stop'",
      '$env:LOCALAPPDATA = $env:THREADPACK_TEST_FIREFOX_LOCALAPPDATA',
      '$env:ProgramFiles = $env:THREADPACK_TEST_FIREFOX_PROGRAMFILES',
      "[Environment]::SetEnvironmentVariable('ProgramFiles(x86)', $env:THREADPACK_TEST_FIREFOX_PROGRAMFILES_X86, 'Process')",
      '$env:PATH = $env:THREADPACK_TEST_FIREFOX_PATH',
      '& $env:THREADPACK_TEST_FIREFOX_LAUNCHER -Check',
    ].join('; ');
    const braveCheck = execFileSync(powershellPath, ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand',
      Buffer.from(firefoxCheckScript, 'utf16le').toString('base64')], {
      encoding: 'utf8', windowsHide: true, env: { ...environment,
        THREADPACK_TEST_FIREFOX_LOCALAPPDATA: fakeFirefoxLocalData,
        THREADPACK_TEST_FIREFOX_PROGRAMFILES: fakeFirefoxProgramFiles,
        THREADPACK_TEST_FIREFOX_PROGRAMFILES_X86: join(root, 'firefox-program-files-x86'),
        THREADPACK_TEST_FIREFOX_PATH: fakeFirefoxPathDirectory,
        THREADPACK_TEST_FIREFOX_LAUNCHER: join(installDirectory, 'Launch-ThreadPack-Desktop.ps1'),
      },
    });
    assert.deepEqual(JSON.parse(braveCheck.trim()), { mode: 'app', webEntry: 'ThreadPack-1.7.1.html', browserDetected: true, isolatedProfileSupported: true });
    const explicitChromiumCheck = execFileSync(powershellPath, ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
      '-File', join(installDirectory, 'Launch-ThreadPack-Desktop.ps1'), '-Check', '-ChromiumPath', fakeBravePath], {
      encoding: 'utf8', windowsHide: true, env: environment,
    });
    assert.deepEqual(JSON.parse(explicitChromiumCheck.trim()), { mode: 'app', webEntry: 'ThreadPack-1.7.1.html', browserDetected: true, isolatedProfileSupported: true });
    assert.throws(() => execFileSync(powershellPath, ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
      '-File', join(installDirectory, 'Launch-ThreadPack-Desktop.ps1'), '-Check', '-ChromiumPath', join(root, 'missing-browser.exe')], {
      encoding: 'utf8', windowsHide: true, env: environment,
    }));
    await rm(fakeBravePath);
    const firefoxCheck = execFileSync(powershellPath, ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand',
      Buffer.from(firefoxCheckScript, 'utf16le').toString('base64')], {
      encoding: 'utf8', windowsHide: true, env: { ...environment,
        THREADPACK_TEST_FIREFOX_LOCALAPPDATA: fakeFirefoxLocalData,
        THREADPACK_TEST_FIREFOX_PROGRAMFILES: fakeFirefoxProgramFiles,
        THREADPACK_TEST_FIREFOX_PROGRAMFILES_X86: join(root, 'firefox-program-files-x86'),
        THREADPACK_TEST_FIREFOX_PATH: fakeFirefoxPathDirectory,
        THREADPACK_TEST_FIREFOX_LAUNCHER: join(installDirectory, 'Launch-ThreadPack-Desktop.ps1'),
      },
    });
    assert.deepEqual(JSON.parse(firefoxCheck.trim()), { mode: 'firefox', webEntry: 'ThreadPack-1.7.1.html', browserDetected: true, isolatedProfileSupported: true });
    await rm(fakeFirefoxPath);
    const fallbackCheck = execFileSync(powershellPath, ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand',
      Buffer.from(firefoxCheckScript, 'utf16le').toString('base64')], {
      encoding: 'utf8', windowsHide: true, env: { ...environment,
        THREADPACK_TEST_FIREFOX_LOCALAPPDATA: fakeFirefoxLocalData,
        THREADPACK_TEST_FIREFOX_PROGRAMFILES: fakeFirefoxProgramFiles,
        THREADPACK_TEST_FIREFOX_PROGRAMFILES_X86: join(root, 'firefox-program-files-x86'),
        THREADPACK_TEST_FIREFOX_PATH: fakeFirefoxPathDirectory,
        THREADPACK_TEST_FIREFOX_LAUNCHER: join(installDirectory, 'Launch-ThreadPack-Desktop.ps1'),
      },
    });
    assert.deepEqual(JSON.parse(fallbackCheck.trim()), { mode: 'default-browser', webEntry: 'ThreadPack-1.7.1.html', browserDetected: false, isolatedProfileSupported: false });
    assert.ok((await readFile(launcherScript, 'utf8')).includes("$appUrl + '?threadpack-profile-isolation=unavailable'"));

    await writeFile(join(dataDirectory, 'user-data-sentinel.txt'), 'preserve browser profile', 'utf8');
    execFileSync(powershellPath, ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', packageInstaller,
      '-InstallDirectory', installDirectory, '-NoShortcuts'], { encoding: 'utf8', windowsHide: true, env: environment });
    const upgradedMarkerContents = (await readFile(join(installDirectory, '.threadpack-install.json'), 'utf8')).replace(/^﻿/, '');
    const upgradedMarker = JSON.parse(upgradedMarkerContents) as { browserDataDirectory?: string };
    assert.equal(upgradedMarker.browserDataDirectory, dataDirectory);
    assert.equal(await readFile(join(dataDirectory, 'user-data-sentinel.txt'), 'utf8'), 'preserve browser profile');

    const broadenAclScript = [
      '$ErrorActionPreference = "Stop"',
      '$acl = [System.IO.Directory]::GetAccessControl($env:THREADPACK_PROFILE_PATH)',
      '$acl.SetAccessRuleProtection($true, $false)',
      'foreach ($rule in @($acl.Access)) { [void]$acl.RemoveAccessRuleSpecific($rule) }',
      '$identities = @([System.Security.Principal.WindowsIdentity]::GetCurrent().User, [System.Security.Principal.SecurityIdentifier]::new("S-1-5-32-545"))',
      'foreach ($identity in $identities) { $inheritance = [System.Security.AccessControl.InheritanceFlags]::ContainerInherit -bor [System.Security.AccessControl.InheritanceFlags]::ObjectInherit; $rule = [System.Security.AccessControl.FileSystemAccessRule]::new($identity, [System.Security.AccessControl.FileSystemRights]::FullControl, $inheritance, [System.Security.AccessControl.PropagationFlags]::None, [System.Security.AccessControl.AccessControlType]::Allow); [void]$acl.AddAccessRule($rule) }',
      '[System.IO.Directory]::SetAccessControl($env:THREADPACK_PROFILE_PATH, $acl)',
    ].join('; ');
    execFileSync(powershellPath, ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand',
      Buffer.from(broadenAclScript, 'utf16le').toString('base64')], {
      encoding: 'utf8', windowsHide: true, env: { ...environment, THREADPACK_PROFILE_PATH: dataDirectory },
    });
    assert.throws(() => execFileSync(powershellPath, ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
      '-File', join(installDirectory, 'Launch-ThreadPack-Desktop.ps1'), '-InitializeProfile'], {
      encoding: 'utf8', windowsHide: true, env: environment,
    }));
    const weakenedAclOutput = execFileSync(powershellPath, ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand',
      Buffer.from(aclScript, 'utf16le').toString('base64')], {
      encoding: 'utf8', windowsHide: true, env: { ...environment, THREADPACK_PROFILE_PATH: dataDirectory },
    });
    assert.equal(JSON.parse(weakenedAclOutput.trim()).unexpectedAllowRules, 1);

    execFileSync(powershellPath, ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', packageUninstaller,
      '-InstallDirectory', installDirectory], { encoding: 'utf8', windowsHide: true, env: environment });
    assert.equal(await readFile(join(dataDirectory, 'user-data-sentinel.txt'), 'utf8'), 'preserve browser profile');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
