[CmdletBinding()]
param(
  [switch]$Check,
  [switch]$InitializeProfile,
  [string]$DataDirectory,
  [string]$ChromiumPath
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

function Assert-NoReparseAncestors {
  param([Parameter(Mandatory = $true)][string]$Path)
  $current = [System.IO.Path]::GetFullPath($Path)
  while ($true) {
    if (Test-Path -LiteralPath $current) {
      $item = Get-Item -LiteralPath $current -Force
      if (($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) {
        throw 'The ThreadPack browser profile cannot contain symbolic links or junctions.'
      }
    }
    $parent = [System.IO.Path]::GetDirectoryName($current)
    if (-not $parent -or $parent -eq $current) { break }
    $current = $parent
  }
}

function Initialize-ThreadPackBrowserProfile {
  param([Parameter(Mandatory = $true)][string]$Path)
  $target = [System.IO.Path]::GetFullPath($Path).TrimEnd('\', '/')
  $root = [System.IO.Path]::GetPathRoot($target)
  if (-not $root -or $target -eq $root.TrimEnd('\', '/') -or $target.Length -le $root.Length) {
    throw 'The ThreadPack browser profile cannot use a drive root.'
  }
  Assert-NoReparseAncestors -Path $target
  $created = -not [System.IO.Directory]::Exists($target)
  if ($created) { [System.IO.Directory]::CreateDirectory($target) | Out-Null }
  $item = Get-Item -LiteralPath $target -Force
  if (-not $item.PSIsContainer -or ($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) {
    throw 'The ThreadPack browser profile path is not a regular directory.'
  }
  $currentSid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value
  $systemSid = 'S-1-5-18'
  $administratorsSid = 'S-1-5-32-544'
  $allowedSids = @($currentSid, $systemSid, $administratorsSid)
  $acl = Get-Acl -LiteralPath $target
  $ownerSid = $acl.GetOwner([System.Security.Principal.SecurityIdentifier]).Value
  if ($ownerSid -ne $currentSid) { throw 'The ThreadPack browser profile must be owned by the current Windows user.' }
  $insecure = -not $acl.AreAccessRulesProtected
  $rightsBySid = @{}
  foreach ($rule in $acl.Access) {
    $sidValue = $rule.IdentityReference.Translate([System.Security.Principal.SecurityIdentifier]).Value
    if ($rule.AccessControlType -eq [System.Security.AccessControl.AccessControlType]::Deny -or
      $rule.AccessControlType -eq [System.Security.AccessControl.AccessControlType]::Allow -and $sidValue -notin $allowedSids) {
      $insecure = $true
    }
    if ($rule.AccessControlType -eq [System.Security.AccessControl.AccessControlType]::Allow) {
      $rightsBySid[$sidValue] = [int]$rightsBySid[$sidValue] -bor [int]$rule.FileSystemRights
    }
  }
  $fullControl = [int][System.Security.AccessControl.FileSystemRights]::FullControl
  foreach ($sidValue in $allowedSids) {
    if ((([int]$rightsBySid[$sidValue]) -band $fullControl) -ne $fullControl) { $insecure = $true }
  }
  if ($insecure -and -not $created -and @(Get-ChildItem -LiteralPath $target -Force).Count -gt 0) {
    throw 'The existing browser profile has data and an insecure ACL. Move or securely repair it before launching ThreadPack.'
  }
  if ($insecure) {
    $acl.SetAccessRuleProtection($true, $false)
    foreach ($rule in @($acl.Access)) { [void]$acl.RemoveAccessRuleSpecific($rule) }
    foreach ($sidValue in $allowedSids) {
      $sid = [System.Security.Principal.SecurityIdentifier]::new($sidValue)
      $inheritance = [System.Security.AccessControl.InheritanceFlags]::ContainerInherit -bor [System.Security.AccessControl.InheritanceFlags]::ObjectInherit
      $rule = [System.Security.AccessControl.FileSystemAccessRule]::new($sid, [System.Security.AccessControl.FileSystemRights]::FullControl,
        $inheritance, [System.Security.AccessControl.PropagationFlags]::None, [System.Security.AccessControl.AccessControlType]::Allow)
      [void]$acl.AddAccessRule($rule)
    }
    Set-Acl -LiteralPath $target -AclObject $acl
  }
  $verified = Get-Acl -LiteralPath $target
  if (-not $verified.AreAccessRulesProtected -or $verified.GetOwner([System.Security.Principal.SecurityIdentifier]).Value -ne $currentSid) {
    throw 'The ThreadPack browser profile ACL could not be protected.'
  }
  $verifiedRights = @{}
  foreach ($rule in $verified.Access) {
    $sidValue = $rule.IdentityReference.Translate([System.Security.Principal.SecurityIdentifier]).Value
    if ($rule.AccessControlType -eq [System.Security.AccessControl.AccessControlType]::Deny -or
      $rule.AccessControlType -eq [System.Security.AccessControl.AccessControlType]::Allow -and $sidValue -notin $allowedSids) {
      throw 'The ThreadPack browser profile grants access to an unexpected Windows principal.'
    }
    if ($rule.AccessControlType -eq [System.Security.AccessControl.AccessControlType]::Allow) {
      $verifiedRights[$sidValue] = [int]$verifiedRights[$sidValue] -bor [int]$rule.FileSystemRights
    }
  }
  foreach ($sidValue in $allowedSids) {
    if ((([int]$verifiedRights[$sidValue]) -band $fullControl) -ne $fullControl) {
      throw 'The ThreadPack browser profile is missing a required Windows access rule.'
    }
  }
}

try {
  if ($Check -and $InitializeProfile) { throw 'Choose either -Check or -InitializeProfile.' }
  if ($ChromiumPath) {
    $ChromiumPath = [System.IO.Path]::GetFullPath($ChromiumPath)
    if (-not (Test-Path -LiteralPath $ChromiumPath -PathType Leaf)) { throw 'The selected Chromium executable does not exist.' }
    $selectedBrowser = Get-Item -LiteralPath $ChromiumPath -Force
    if (($selectedBrowser.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) { throw 'The selected Chromium executable cannot be a symbolic link.' }
  }
  $packageRoot = [System.IO.Path]::GetFullPath($PSScriptRoot).TrimEnd('\', '/')
  $manifestPath = Join-Path $packageRoot 'PORTABLE-MANIFEST.json'
  $manifest = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
  $webEntry = [string]$manifest.webEntry
  if ($manifest.format -ne 'threadpack_windows_portable' -or $webEntry -notmatch '^ThreadPack-[A-Za-z0-9][A-Za-z0-9.+-]{0,80}\.html$') {
    throw 'The portable manifest has no supported Web entry.'
  }
  $htmlPath = Join-Path $packageRoot $webEntry
  if (-not (Test-Path -LiteralPath $htmlPath -PathType Leaf)) { throw 'The portable Web entry is missing.' }
  $htmlInfo = Get-Item -LiteralPath $htmlPath -Force
  $webEntryRecord = $manifest.files.PSObject.Properties[$webEntry]
  if (($htmlInfo.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0 -or -not $webEntryRecord -or $webEntryRecord.Value.bytes -ne $htmlInfo.Length -or $webEntryRecord.Value.sha256 -notmatch '^[a-fA-F0-9]{64}$') {
    throw 'The portable Web entry failed its package integrity check.'
  }
  $actualWebEntryHash = Get-ThreadPackFileHash -Path $htmlPath
  if ($actualWebEntryHash -ne $webEntryRecord.Value.sha256.ToLowerInvariant()) {
    throw 'The portable Web entry failed its package integrity check.'
  }
  $appUrl = [Uri]::new([System.IO.Path]::GetFullPath($htmlPath)).AbsoluteUri
  $profilePath = $DataDirectory
  $markerPath = Join-Path $packageRoot '.threadpack-install.json'
  if (-not $profilePath -and (Test-Path -LiteralPath $markerPath -PathType Leaf)) {
    $marker = Get-Content -LiteralPath $markerPath -Raw | ConvertFrom-Json
    if ($marker.format -ne 'threadpack_windows_install' -or [System.IO.Path]::GetFullPath([string]$marker.installDirectory).TrimEnd('\', '/') -ne $packageRoot) {
      throw 'The installed ThreadPack marker does not match this application directory.'
    }
    $profilePath = [string]$marker.browserDataDirectory
  }
  if (-not $profilePath) { $profilePath = $packageRoot + '.data' }
  $profilePath = [System.IO.Path]::GetFullPath($profilePath).TrimEnd('\', '/')
  $pathSeparator = [System.IO.Path]::DirectorySeparatorChar.ToString()
  $profileCompare = $profilePath.ToLowerInvariant()
  $packageCompare = $packageRoot.ToLowerInvariant()
  $profileOverlapsPackage = $profileCompare -eq $packageCompare -or $profileCompare.StartsWith($packageCompare + $pathSeparator) -or $packageCompare.StartsWith($profileCompare + $pathSeparator)
  if ($profileOverlapsPackage) {
    throw 'The ThreadPack browser profile must be separate from the application package.'
  }
  $browserPath = $null
  $browserKind = $null
  $browserCandidates = @()
  $firefoxCandidates = @()
  foreach ($basePath in @($env:LOCALAPPDATA, $env:ProgramFiles, [Environment]::GetEnvironmentVariable('ProgramFiles(x86)'))) {
    if (-not $basePath) { continue }
    $browserCandidates += Join-Path $basePath 'Microsoft\Edge\Application\msedge.exe'
    $browserCandidates += Join-Path $basePath 'Google\Chrome\Application\chrome.exe'
    $browserCandidates += Join-Path $basePath 'Google\Chrome Beta\Application\chrome.exe'
    $browserCandidates += Join-Path $basePath 'Google\Chrome Dev\Application\chrome.exe'
    $browserCandidates += Join-Path $basePath 'Google\Chrome SxS\Application\chrome.exe'
    $browserCandidates += Join-Path $basePath 'BraveSoftware\Brave-Browser\Application\brave.exe'
    $browserCandidates += Join-Path $basePath 'Vivaldi\Application\vivaldi.exe'
    $browserCandidates += Join-Path $basePath 'Chromium\Application\chrome.exe'
    $firefoxCandidates += Join-Path $basePath 'Mozilla Firefox\firefox.exe'
  }
  if ($ChromiumPath) {
    $browserPath = $ChromiumPath
    $browserKind = 'chromium'
  } else {
    foreach ($candidate in $browserCandidates) {
      if (Test-Path -LiteralPath $candidate -PathType Leaf) { $browserPath = $candidate; $browserKind = 'chromium'; break }
    }
    if (-not $browserPath) {
      foreach ($name in @('msedge.exe', 'chrome.exe', 'google-chrome.exe', 'brave.exe', 'vivaldi.exe', 'chromium.exe')) {
        $command = Get-Command -Name $name -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($command) { $browserPath = $command.Source; $browserKind = 'chromium'; break }
      }
    }
    if (-not $browserPath) {
      foreach ($candidate in $firefoxCandidates) {
        if (Test-Path -LiteralPath $candidate -PathType Leaf) { $browserPath = $candidate; $browserKind = 'firefox'; break }
      }
    }
    if (-not $browserPath) {
      $command = Get-Command -Name 'firefox.exe' -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
      if ($command) { $browserPath = $command.Source; $browserKind = 'firefox' }
    }
  }
  $mode = if ($browserKind -eq 'chromium') { 'app' } elseif ($browserKind -eq 'firefox') { 'firefox' } else { 'default-browser' }
  if ($Check) {
    @{ mode = $mode; webEntry = $webEntry; browserDetected = [bool]$browserPath; isolatedProfileSupported = [bool]$browserKind } | ConvertTo-Json -Compress
    exit 0
  }
  if ($InitializeProfile) {
    Initialize-ThreadPackBrowserProfile -Path $profilePath
    @{ status = 'ready'; directoryProtected = $true } | ConvertTo-Json -Compress
    exit 0
  }
  $processInfo = [System.Diagnostics.ProcessStartInfo]::new()
  $processInfo.WorkingDirectory = $packageRoot
  $processInfo.WindowStyle = [System.Diagnostics.ProcessWindowStyle]::Normal
  if ($browserKind -eq 'chromium') {
    Initialize-ThreadPackBrowserProfile -Path $profilePath
    if ($profilePath.Contains('"')) { throw 'The ThreadPack browser profile path contains an unsupported quotation mark.' }
    $processInfo.FileName = $browserPath
    $processInfo.Arguments = '--user-data-dir="' + $profilePath + '" --app="' + $appUrl + '"'
    $processInfo.UseShellExecute = $false
  } elseif ($browserKind -eq 'firefox') {
    Initialize-ThreadPackBrowserProfile -Path $profilePath
    if ($profilePath.Contains('"')) { throw 'The ThreadPack browser profile path contains an unsupported quotation mark.' }
    $processInfo.FileName = $browserPath
    $processInfo.Arguments = '-no-remote -profile "' + $profilePath + '" "' + $appUrl + '"'
    $processInfo.UseShellExecute = $false
  } else {
    $processInfo.FileName = $appUrl + '?threadpack-profile-isolation=unavailable'
    $processInfo.UseShellExecute = $true
  }
  $process = [System.Diagnostics.Process]::Start($processInfo)
  if (-not $process) { throw 'The application window could not be opened.' }
  $process.Dispose()
} catch {
  [Console]::Error.WriteLine('ThreadPack could not open its offline application or protect its local browser profile. Check the package, profile path and installed browser.')
  exit 1
}
