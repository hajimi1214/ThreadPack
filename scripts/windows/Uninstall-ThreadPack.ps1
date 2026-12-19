[CmdletBinding()]
param(
  [string]$InstallDirectory = (Join-Path $env:LOCALAPPDATA 'Programs\ThreadPack'),
  [switch]$KeepUninstallLauncher
)

$ErrorActionPreference = 'Stop'

function Get-ThreadPackFileHash {
  param([Parameter(Mandatory = $true)][string]$Path)
  $sha256 = [System.Security.Cryptography.SHA256]::Create()
  try {
    $stream = [System.IO.File]::OpenRead($Path)
    try { return ([System.BitConverter]::ToString($sha256.ComputeHash($stream))).Replace('-', '').ToLowerInvariant() }
    finally { $stream.Dispose() }
  }
  finally { $sha256.Dispose() }
}

$target = [System.IO.Path]::GetFullPath($InstallDirectory).TrimEnd('\', '/')
$root = [System.IO.Path]::GetPathRoot($target)
if ($target -eq $root.TrimEnd('\', '/') -or $target.Length -le $root.Length) { throw 'A drive root cannot be uninstalled.' }
if (-not (Test-Path -LiteralPath $target -PathType Container)) {
  Write-Output 'ThreadPack is not installed at the selected location.'
  exit 0
}
$targetItem = Get-Item -LiteralPath $target -Force
if (($targetItem.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) { throw 'Refusing to remove a linked install directory.' }
$manifestPath = Join-Path $target 'PORTABLE-MANIFEST.json'
$markerPath = Join-Path $target '.threadpack-install.json'
if (-not (Test-Path -LiteralPath $manifestPath -PathType Leaf) -or -not (Test-Path -LiteralPath $markerPath -PathType Leaf)) {
  throw 'The selected directory does not contain a recognized ThreadPack installation.'
}
foreach ($path in @($manifestPath, $markerPath)) {
  if ((Get-Item -LiteralPath $path -Force).Attributes -band [System.IO.FileAttributes]::ReparsePoint) {
    throw 'The install manifest or marker is linked.'
  }
}
$manifest = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
$marker = Get-Content -LiteralPath $markerPath -Raw | ConvertFrom-Json
if ($manifest.format -ne 'threadpack_windows_portable' -or $marker.format -ne 'threadpack_windows_install' -or $marker.installDirectory -ne $target) {
  throw 'The ThreadPack install marker is invalid or belongs to another location.'
}
$payloadNames = @($manifest.files.PSObject.Properties | ForEach-Object { $_.Name })
if ($payloadNames.Count -lt 1 -or @($payloadNames | Where-Object { [System.IO.Path]::GetFileName($_) -ne $_ -or $_ -match '[/\\]' -or $_ -in @('PORTABLE-MANIFEST.json', 'SHA256SUMS.txt', '.threadpack-install.json') }).Count -gt 0) {
  throw 'The installed manifest contains an unsafe file name.'
}
if (-not $manifest.appLauncher -or $manifest.appLauncher -notin $payloadNames) { throw 'The installed manifest does not declare a valid application launcher.' }
$manifestHash = Get-ThreadPackFileHash -Path $manifestPath
if ($marker.manifestSha256 -ne $manifestHash) { throw 'The installed manifest does not match its installation marker.' }
$checksumsPath = Join-Path $target 'SHA256SUMS.txt'
if (-not (Test-Path -LiteralPath $checksumsPath -PathType Leaf)) { throw 'The installed checksum list is missing.' }
$expectedChecksums = @($payloadNames + 'PORTABLE-MANIFEST.json')
$checksumMap = @{}
foreach ($line in Get-Content -LiteralPath $checksumsPath) {
  if ($line -notmatch '^([a-fA-F0-9]{64})  (.+)$' -or $Matches[2] -notin $expectedChecksums -or $checksumMap.ContainsKey($Matches[2])) {
    throw 'The installed checksum list is malformed.'
  }
  $checksumMap[$Matches[2]] = $Matches[1].ToLowerInvariant()
}
foreach ($name in $expectedChecksums) {
  if (-not $checksumMap.ContainsKey($name)) { throw ('The checksum list omits: ' + $name) }
  $path = Join-Path $target $name
  if (-not (Test-Path -LiteralPath $path -PathType Leaf)) { throw ('An installed package file is missing: ' + $name) }
  $item = Get-Item -LiteralPath $path -Force
  if (($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) { throw ('An installed package file is linked: ' + $name) }
  $hash = Get-ThreadPackFileHash -Path $path
  if ($hash -ne $checksumMap[$name]) { throw ('An installed package file was changed: ' + $name) }
}
if ($checksumMap.Count -ne $expectedChecksums.Count) { throw 'The installed checksum list does not match its manifest.' }
foreach ($entry in $manifest.files.PSObject.Properties) {
  if ($entry.Value.bytes -lt 0 -or $entry.Value.sha256 -notmatch '^[a-fA-F0-9]{64}$') { throw ('Installed package metadata is invalid: ' + $entry.Name) }
  $path = Join-Path $target $entry.Name
  $item = Get-Item -LiteralPath $path -Force
  $hash = Get-ThreadPackFileHash -Path $path
  if ($item.Length -ne $entry.Value.bytes -or $hash -ne $entry.Value.sha256.ToLowerInvariant()) {
    throw ('An installed package file does not match its manifest: ' + $entry.Name)
  }
}
$allowed = @($manifest.files.PSObject.Properties | ForEach-Object { $_.Name }) + @('PORTABLE-MANIFEST.json', 'SHA256SUMS.txt', '.threadpack-install.json')
$items = @(Get-ChildItem -LiteralPath $target -Force)
if (@($items | Where-Object { $_.PSIsContainer -or $_.Name -notin $allowed -or ($_.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0 }).Count -gt 0) {
  throw 'The install directory contains unrecognized files. Move them before uninstalling ThreadPack.'
}

$programs = Join-Path ([Environment]::GetFolderPath('StartMenu')) 'Programs\ThreadPack'
$startShortcutPath = Join-Path $programs 'ThreadPack.lnk'
$shortcutPaths = @($startShortcutPath, (Join-Path ([Environment]::GetFolderPath('Desktop')) 'ThreadPack.lnk'))
$expectedShortcutTarget = [System.IO.Path]::GetFullPath((Join-Path $target $manifest.appLauncher))
$existingShortcuts = @($shortcutPaths | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf })
if ($existingShortcuts.Count -gt 0) {
  $shell = New-Object -ComObject WScript.Shell
  foreach ($shortcutPath in $existingShortcuts) {
  if (-not (Test-Path -LiteralPath $shortcutPath -PathType Leaf)) { continue }
  $shortcut = $shell.CreateShortcut($shortcutPath)
  $shortcutTarget = [System.IO.Path]::GetFullPath($shortcut.TargetPath)
  if ($shortcutTarget.Equals($expectedShortcutTarget, [StringComparison]::OrdinalIgnoreCase)) {
    Remove-Item -LiteralPath $shortcutPath -Force
  }
  }
}
if ((Test-Path -LiteralPath $programs -PathType Container) -and @(Get-ChildItem -LiteralPath $programs -Force).Count -eq 0) {
  Remove-Item -LiteralPath $programs -Force
}
$browserDataDirectory = [string]$marker.browserDataDirectory
if ($browserDataDirectory) { Write-Output ('The browser profile data directory is preserved at ' + $browserDataDirectory) }
if ($KeepUninstallLauncher) {
  $systemRoot = if ($env:SystemRoot) { $env:SystemRoot } else { 'C:\Windows' }
  $cmdPath = Join-Path $systemRoot 'System32\cmd.exe'
  $cleanupDirectory = Split-Path -Parent $target
  $helperName = 'ThreadPack-uninstall-' + [guid]::NewGuid().ToString('N')
  $helperPath = Join-Path $cleanupDirectory ($helperName + '.cmd')
  $targetFilePath = Join-Path $cleanupDirectory ($helperName + '.txt')
  $newline = [Environment]::NewLine
  [System.IO.File]::WriteAllText($targetFilePath, $target, [System.Text.UTF8Encoding]::new($false))
  $helper = '@echo off' + $newline +
    'setlocal DisableDelayedExpansion' + $newline +
    'chcp 65001 >nul' + $newline +
    'for /f "usebackq delims=" %%T in ("%~dp0' + $helperName + '.txt") do set "THREADPACK_TARGET=%%T"' + $newline +
    'if not defined THREADPACK_TARGET exit /b 1' + $newline +
    'set /a THREADPACK_ATTEMPTS=0' + $newline +
    'ping 127.0.0.1 -n 3 >nul' + $newline +
    ':retry' + $newline +
    'set /a THREADPACK_ATTEMPTS+=1' + $newline +
    'rmdir /s /q "%THREADPACK_TARGET%" >nul 2>&1' + $newline +
    'if exist "%THREADPACK_TARGET%" (' + $newline +
    '  if %THREADPACK_ATTEMPTS% GEQ 40 exit /b 1' + $newline +
    '  ping 127.0.0.1 -n 2 >nul' + $newline +
    '  goto retry' + $newline +
    ')' + $newline +
    'del /f /q "%~dp0' + $helperName + '.txt" >nul 2>&1' + $newline +
    'del /f /q "%~f0" >nul 2>&1' + $newline
  [System.IO.File]::WriteAllText($helperPath, $helper, [System.Text.Encoding]::ASCII)
  Start-Process -FilePath $cmdPath -ArgumentList @('/d', '/c', ('call "' + $helperName + '.cmd"')) -WorkingDirectory $cleanupDirectory -WindowStyle Hidden | Out-Null
  Write-Output ('ThreadPack uninstall cleanup was scheduled for ' + $target + '.')
  exit 0
}
Remove-Item -LiteralPath $target -Recurse -Force
Write-Output ('ThreadPack was removed from ' + $target + '. Browser-stored project data is unchanged.')
