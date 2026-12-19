[CmdletBinding()]
param(
  [string]$InstallDirectory = (Join-Path $env:LOCALAPPDATA 'Programs\ThreadPack'),
  [string]$DataDirectory,
  [switch]$NoShortcuts,
  [switch]$DesktopShortcut
)

$ErrorActionPreference = 'Stop'

function New-ThreadPackShortcut {
  param(
    [Parameter(Mandatory = $true)][object]$Shell,
    [Parameter(Mandatory = $true)][string]$Path,
    [Parameter(Mandatory = $true)][string]$TargetPath,
    [Parameter(Mandatory = $true)][string]$WorkingDirectory
  )
  $expectedTarget = [System.IO.Path]::GetFullPath($TargetPath)
  if (Test-Path -LiteralPath $Path -PathType Leaf) {
    $existing = $Shell.CreateShortcut($Path)
    $existingTarget = [System.IO.Path]::GetFullPath($existing.TargetPath)
    if ($existingTarget.Equals($expectedTarget, [StringComparison]::OrdinalIgnoreCase)) { return }
    throw 'A shortcut already exists at ' + $Path + ' and points elsewhere.'
  }
  $shortcut = $Shell.CreateShortcut($Path)
  $shortcut.TargetPath = $expectedTarget
  $shortcut.WorkingDirectory = $WorkingDirectory
  $shortcut.Description = 'ThreadPack offline project memory and MCP tools'
  $shortcut.Save()
}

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

$source = [System.IO.Path]::GetFullPath($PSScriptRoot).TrimEnd('\', '/')
$target = [System.IO.Path]::GetFullPath($InstallDirectory).TrimEnd('\', '/')
$separator = [System.IO.Path]::DirectorySeparatorChar.ToString()
$markerPath = Join-Path $target '.threadpack-install.json'
$dataTarget = $null
if ($DataDirectory) {
  $dataTarget = [System.IO.Path]::GetFullPath($DataDirectory).TrimEnd('\', '/')
} elseif (Test-Path -LiteralPath $markerPath -PathType Leaf) {
  $priorMarker = Get-Content -LiteralPath $markerPath -Raw | ConvertFrom-Json
  if ($priorMarker.browserDataDirectory) { $dataTarget = [System.IO.Path]::GetFullPath([string]$priorMarker.browserDataDirectory).TrimEnd('\', '/') }
}
if (-not $dataTarget) { $dataTarget = $target + '.data' }
$sourceCompare = $source
$targetCompare = $target
if ([System.IO.Path]::DirectorySeparatorChar -eq '\') {
  $sourceCompare = $source.ToLowerInvariant()
  $targetCompare = $target.ToLowerInvariant()
}
if ($sourceCompare -eq $targetCompare -or $sourceCompare.StartsWith($targetCompare + $separator) -or $targetCompare.StartsWith($sourceCompare + $separator)) {
  throw 'Choose an install directory separate from the extracted package folder.'
}
$root = [System.IO.Path]::GetPathRoot($target)
if ($target -eq $root.TrimEnd('\', '/') -or $target.Length -le $root.Length) { throw 'A drive root cannot be used as the install directory.' }
$dataRoot = [System.IO.Path]::GetPathRoot($dataTarget)
if (-not $dataRoot -or $dataTarget -eq $dataRoot.TrimEnd('\', '/') -or $dataTarget.Length -le $dataRoot.Length) {
  throw 'The browser data directory cannot be a drive root.'
}
$dataCompare = if ([System.IO.Path]::DirectorySeparatorChar -eq '\') { $dataTarget.ToLowerInvariant() } else { $dataTarget }
$dataOverlapsInstall = $dataCompare -eq $targetCompare -or $dataCompare.StartsWith($targetCompare + $separator) -or $targetCompare.StartsWith($dataCompare + $separator)
$dataOverlapsSource = $dataCompare -eq $sourceCompare -or $dataCompare.StartsWith($sourceCompare + $separator) -or $sourceCompare.StartsWith($dataCompare + $separator)
if ($dataOverlapsInstall -or $dataOverlapsSource) {
  throw 'The browser data directory must be separate from the install and extracted package directories.'
}
$dataAncestor = $dataTarget
while ($true) {
  if (Test-Path -LiteralPath $dataAncestor) {
    $dataItem = Get-Item -LiteralPath $dataAncestor -Force
    if (($dataItem.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) { throw 'The browser data directory cannot pass through symbolic links or junctions.' }
    if ($dataAncestor -eq $dataTarget -and -not $dataItem.PSIsContainer) { throw 'The browser data directory must be a directory.' }
  }
  $dataParent = [System.IO.Path]::GetDirectoryName($dataAncestor)
  if (-not $dataParent -or $dataParent -eq $dataAncestor) { break }
  $dataAncestor = $dataParent
}
$programFilesX86 = [Environment]::GetEnvironmentVariable('ProgramFiles(x86)')
$protectedRoots = @($env:SystemRoot, $env:ProgramFiles, $programFilesX86, $env:ProgramData) | Where-Object { $_ }
foreach ($protectedRoot in $protectedRoots) {
  $protectedPath = [System.IO.Path]::GetFullPath($protectedRoot).TrimEnd('\', '/')
  if ($targetCompare -eq $protectedPath.ToLowerInvariant() -or $targetCompare.StartsWith($protectedPath.ToLowerInvariant() + $separator)) {
    throw 'Install to a per-user or data-drive directory, not a Windows system directory.'
  }
}

$manifestPath = Join-Path $source 'PORTABLE-MANIFEST.json'
$checksumsPath = Join-Path $source 'SHA256SUMS.txt'
$manifest = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
if ($manifest.format -ne 'threadpack_windows_portable' -or -not $manifest.runtimeIncluded -or $manifest.runtimeFile -ne 'node.exe') {
  throw 'The selected package manifest is unsupported.'
}
$payloadNames = @($manifest.files.PSObject.Properties | ForEach-Object { $_.Name })
if ($payloadNames.Count -lt 1 -or @($payloadNames | Where-Object { [System.IO.Path]::GetFileName($_) -ne $_ -or $_ -match '[/\\]' -or $_ -in @('PORTABLE-MANIFEST.json', 'SHA256SUMS.txt', '.threadpack-install.json') }).Count -gt 0) {
  throw 'The portable manifest contains an unsafe file name.'
}
foreach ($launcherName in @($manifest.appLauncher, $manifest.cliLauncher)) {
  if (-not $launcherName -or $launcherName -notin $payloadNames) { throw 'The package launchers are not listed in the manifest.' }
}
$totalBytes = 0L
foreach ($entry in $manifest.files.PSObject.Properties) {
  if ($entry.Value.bytes -lt 0 -or $entry.Value.sha256 -notmatch '^[a-fA-F0-9]{64}$') {
    throw ('Package metadata is invalid: ' + $entry.Name)
  }
  $path = Join-Path $source $entry.Name
  if (-not (Test-Path -LiteralPath $path -PathType Leaf)) { throw ('Package file is missing: ' + $entry.Name) }
  $item = Get-Item -LiteralPath $path -Force
  if (($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0 -or $item.Length -ne $entry.Value.bytes) {
    throw ('Package file type or length is invalid: ' + $entry.Name)
  }
  $hash = Get-ThreadPackFileHash -Path $path
  if ($hash -ne $entry.Value.sha256) { throw ('Package hash does not match: ' + $entry.Name) }
  $totalBytes += $item.Length
}
$manifestHash = Get-ThreadPackFileHash -Path $manifestPath
$checksumLines = Get-Content -LiteralPath $checksumsPath
$checksumMap = @{}
$checksumNamesExpected = @($payloadNames + 'PORTABLE-MANIFEST.json')
foreach ($line in $checksumLines) {
  if ($line -notmatch '^([a-fA-F0-9]{64})  (.+)$') { throw 'The package checksum list is malformed.' }
  if ($Matches[2] -notin $checksumNamesExpected -or $checksumMap.ContainsKey($Matches[2])) { throw 'The package checksum list contains an unexpected or duplicate file.' }
  $checksumMap[$Matches[2]] = $Matches[1].ToLowerInvariant()
}
foreach ($name in $checksumNamesExpected) {
  if (-not $checksumMap.ContainsKey($name)) { throw ('The checksum list omits: ' + $name) }
  $path = Join-Path $source $name
  $hash = Get-ThreadPackFileHash -Path $path
  if ($hash -ne $checksumMap[$name]) { throw ('The checksum list does not match: ' + $name) }
}
if ($checksumMap.Count -ne $checksumNamesExpected.Count) { throw 'The package checksum list does not match its manifest.' }

$drive = [System.IO.DriveInfo]::new($root)
if (-not $drive.IsReady -or $drive.AvailableFreeSpace -lt ($totalBytes + 16MB)) { throw 'The selected drive does not have enough free space for a safe install.' }
$parent = Split-Path -Parent $target
if (-not (Test-Path -LiteralPath $parent -PathType Container)) { New-Item -ItemType Directory -Path $parent -Force | Out-Null }
$stage = $target + '.installing-' + [guid]::NewGuid().ToString('N')
$backup = $target + '.previous-' + [guid]::NewGuid().ToString('N')
$hadPrevious = $false

if (Test-Path -LiteralPath $target) {
  $existing = Get-Item -LiteralPath $target -Force
  if (-not $existing.PSIsContainer -or ($existing.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0 -or -not (Test-Path -LiteralPath $markerPath -PathType Leaf)) {
    throw 'The destination already exists and is not a recognized ThreadPack installation.'
  }
  $installedMarker = Get-Content -LiteralPath $markerPath -Raw | ConvertFrom-Json
  if ($installedMarker.format -ne 'threadpack_windows_install' -or $installedMarker.installDirectory -ne $target) {
    throw 'The existing install marker does not match this destination.'
  }
  $existingManifestPath = Join-Path $target 'PORTABLE-MANIFEST.json'
  $existingManifestHash = Get-ThreadPackFileHash -Path $existingManifestPath
  if ($installedMarker.manifestSha256 -ne $existingManifestHash) { throw 'The existing install manifest does not match its marker.' }
  $existingManifest = Get-Content -LiteralPath $existingManifestPath -Raw | ConvertFrom-Json
  if ($existingManifest.format -ne 'threadpack_windows_portable') { throw 'The existing install manifest is unsupported.' }
  $existingPayloadNames = @($existingManifest.files.PSObject.Properties | ForEach-Object { $_.Name })
  if ($existingPayloadNames.Count -lt 1 -or @($existingPayloadNames | Where-Object { [System.IO.Path]::GetFileName($_) -ne $_ -or $_ -match '[/\\]' -or $_ -in @('PORTABLE-MANIFEST.json', 'SHA256SUMS.txt', '.threadpack-install.json') }).Count -gt 0) {
    throw 'The existing install manifest contains an unsafe file name.'
  }
  $existingChecksumPath = Join-Path $target 'SHA256SUMS.txt'
  if (-not (Test-Path -LiteralPath $existingChecksumPath -PathType Leaf)) { throw 'The existing install checksum list is missing.' }
  $existingChecksumNames = @($existingPayloadNames + 'PORTABLE-MANIFEST.json')
  $existingChecksumMap = @{}
  foreach ($line in Get-Content -LiteralPath $existingChecksumPath) {
    if ($line -notmatch '^([a-fA-F0-9]{64})  (.+)$' -or $Matches[2] -notin $existingChecksumNames -or $existingChecksumMap.ContainsKey($Matches[2])) {
      throw 'The existing install checksum list is malformed.'
    }
    $existingChecksumMap[$Matches[2]] = $Matches[1].ToLowerInvariant()
  }
  foreach ($name in $existingChecksumNames) {
    if (-not $existingChecksumMap.ContainsKey($name)) { throw ('The existing checksum list omits: ' + $name) }
    $path = Join-Path $target $name
    if (-not (Test-Path -LiteralPath $path -PathType Leaf)) { throw ('An existing install file is missing: ' + $name) }
    $item = Get-Item -LiteralPath $path -Force
    if (($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) { throw ('An existing install file is linked: ' + $name) }
    $hash = Get-ThreadPackFileHash -Path $path
    if ($hash -ne $existingChecksumMap[$name]) { throw ('An existing install file was changed: ' + $name) }
  }
  if ($existingChecksumMap.Count -ne $existingChecksumNames.Count) { throw 'The existing checksum list does not match its manifest.' }
  foreach ($entry in $existingManifest.files.PSObject.Properties) {
    if ($entry.Value.bytes -lt 0 -or $entry.Value.sha256 -notmatch '^[a-fA-F0-9]{64}$') { throw ('Existing install metadata is invalid: ' + $entry.Name) }
    $path = Join-Path $target $entry.Name
    $item = Get-Item -LiteralPath $path -Force
    if ($item.Length -ne $entry.Value.bytes -or $existingChecksumMap[$entry.Name] -ne $entry.Value.sha256.ToLowerInvariant()) {
      throw ('An existing install file does not match its manifest: ' + $entry.Name)
    }
  }
  $existingNames = @(Get-ChildItem -LiteralPath $target -Force)
  $allowedExisting = @($existingManifest.files.PSObject.Properties | ForEach-Object { $_.Name }) + @('PORTABLE-MANIFEST.json', 'SHA256SUMS.txt', '.threadpack-install.json')
  if (@($existingNames | Where-Object { $_.Name -notin $allowedExisting -or $_.PSIsContainer -or ($_.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0 }).Count -gt 0) {
    throw 'The existing install directory contains user-added files; move them before upgrading.'
  }
}

try {
  New-Item -ItemType Directory -Path $stage -ErrorAction Stop | Out-Null
  foreach ($name in @($payloadNames + @('PORTABLE-MANIFEST.json', 'SHA256SUMS.txt'))) {
    Copy-Item -LiteralPath (Join-Path $source $name) -Destination (Join-Path $stage $name)
  }
  $marker = @{ format = 'threadpack_windows_install'; version = $manifest.version; installDirectory = $target; browserDataDirectory = $dataTarget; manifestSha256 = $manifestHash; installedAt = [DateTime]::UtcNow.ToString('o') }
  $marker | ConvertTo-Json -Compress | Set-Content -LiteralPath (Join-Path $stage '.threadpack-install.json') -Encoding utf8
  if (Test-Path -LiteralPath $target) { Move-Item -LiteralPath $target -Destination $backup; $hadPrevious = $true }
  try {
    Move-Item -LiteralPath $stage -Destination $target
  } catch {
    if ($hadPrevious -and (Test-Path -LiteralPath $backup)) { Move-Item -LiteralPath $backup -Destination $target }
    throw
  }
  if ($hadPrevious) {
    try { Remove-Item -LiteralPath $backup -Recurse -Force }
    catch { Write-Warning 'The previous installation remains in its backup directory: ' + $backup }
  }
} catch {
  if (Test-Path -LiteralPath $stage) { Remove-Item -LiteralPath $stage -Recurse -Force }
  throw
}

if (-not $NoShortcuts) {
  try {
    $shell = New-Object -ComObject WScript.Shell
    $programs = Join-Path ([Environment]::GetFolderPath('StartMenu')) 'Programs\ThreadPack'
    New-Item -ItemType Directory -Path $programs -Force | Out-Null
    New-ThreadPackShortcut -Shell $shell -Path (Join-Path $programs 'ThreadPack.lnk') -TargetPath (Join-Path $target $manifest.appLauncher) -WorkingDirectory $target
    if ($DesktopShortcut) {
      New-ThreadPackShortcut -Shell $shell -Path (Join-Path ([Environment]::GetFolderPath('Desktop')) 'ThreadPack.lnk') -TargetPath (Join-Path $target $manifest.appLauncher) -WorkingDirectory $target
    }
  } catch {
    Write-Warning 'ThreadPack installed, but shortcut creation failed. Launch Launch-ThreadPack-Desktop.cmd from the install directory.'
  }
}
Write-Output ('ThreadPack ' + $manifest.version + ' installed to ' + $target)
Write-Output ('Browser project data will be stored separately at ' + $dataTarget)
