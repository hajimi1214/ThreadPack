$ErrorActionPreference = 'Stop'

function Assert-NoReparseAncestors {
  param([Parameter(Mandatory = $true)][string]$Path)
  $current = [System.IO.Path]::GetFullPath($Path)
  while ($true) {
    if (Test-Path -LiteralPath $current) {
      $item = Get-Item -LiteralPath $current -Force
      if (($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) {
        throw 'The encrypted MCP credential path contains a symbolic link or junction.'
      }
    }
    $parent = [System.IO.Path]::GetDirectoryName($current)
    if (-not $parent -or $parent -eq $current) { break }
    $current = $parent
  }
}

function Assert-PrivateCredentialAcl {
  param([Parameter(Mandatory = $true)][string]$Path, [Parameter(Mandatory = $true)][bool]$RequireDirectory)
  Assert-NoReparseAncestors -Path $Path
  $identity = [System.Security.Principal.WindowsIdentity]::GetCurrent()
  $currentSid = $identity.User.Value
  $allowed = @($currentSid, 'S-1-5-18', 'S-1-5-32-544')
  $isDirectory = [System.IO.Directory]::Exists($Path)
  if ($RequireDirectory -ne $isDirectory) { throw 'The encrypted MCP credential path has an unexpected file type.' }
  $acl = if ($RequireDirectory) { [System.IO.Directory]::GetAccessControl($Path) } else { [System.IO.File]::GetAccessControl($Path) }
  if ((-not $acl.AreAccessRulesProtected) -or ($acl.GetOwner([System.Security.Principal.SecurityIdentifier]).Value -ne $currentSid)) {
    throw 'The encrypted MCP credential is not protected for the current Windows user.'
  }
  foreach ($rule in $acl.Access) {
    $sid = $rule.IdentityReference.Translate([System.Security.Principal.SecurityIdentifier]).Value
    if ($rule.AccessControlType -eq [System.Security.AccessControl.AccessControlType]::Allow -and $sid -notin $allowed) {
      throw 'The encrypted MCP credential grants access to an unexpected Windows principal.'
    }
  }
  foreach ($sid in $allowed) {
    $matchingRules = @($acl.Access | Where-Object {
      $_.AccessControlType -eq [System.Security.AccessControl.AccessControlType]::Allow -and $_.IdentityReference.Translate([System.Security.Principal.SecurityIdentifier]).Value -eq $sid
    })
    if ($matchingRules.Count -eq 0) { throw 'The encrypted MCP credential is missing a required Windows access rule.' }
  }
}

function Get-UniqueOptionValue {
  param([Parameter(Mandatory = $true)][string[]]$Arguments, [Parameter(Mandatory = $true)][string]$Option)
  $indices = @()
  for ($index = 0; $index -lt $Arguments.Count; $index++) {
    if ($Arguments[$index] -ceq $Option) { $indices += $index }
  }
  if ($indices.Count -ne 1 -or $indices[0] + 1 -ge $Arguments.Count -or $Arguments[$indices[0] + 1].StartsWith('--')) {
    throw 'The MCP launcher arguments do not match the encrypted client credential.'
  }
  return $Arguments[$indices[0] + 1]
}

function Get-ThreadPackSha256 {
  param([Parameter(Mandatory = $true)][string]$Path)
  $sha256 = [System.Security.Cryptography.SHA256]::Create()
  try {
    $stream = [System.IO.File]::OpenRead($Path)
    try { return ([System.BitConverter]::ToString($sha256.ComputeHash($stream))).Replace('-', '').ToLowerInvariant() }
    finally { $stream.Dispose() }
  } finally { $sha256.Dispose() }
}

function ConvertTo-NativeArgument {
  param([Parameter(Mandatory = $true)][AllowEmptyString()][string]$Value)
  if ($Value.Length -gt 0 -and $Value -notmatch '[\s"]') { return $Value }
  $builder = [System.Text.StringBuilder]::new()
  [void]$builder.Append('"')
  $backslashes = 0
  foreach ($character in $Value.ToCharArray()) {
    if ($character -eq '\') { $backslashes++; continue }
    if ($character -eq '"') {
      [void]$builder.Append(('\' * (2 * $backslashes + 1)))
      [void]$builder.Append('"')
      $backslashes = 0
      continue
    }
    if ($backslashes -gt 0) { [void]$builder.Append(('\' * $backslashes)); $backslashes = 0 }
    [void]$builder.Append($character)
  }
  if ($backslashes -gt 0) { [void]$builder.Append(('\' * (2 * $backslashes))) }
  [void]$builder.Append('"')
  return $builder.ToString()
}

$secure = $null
$payload = $null
$payloadText = $null
$protectedBytes = $null
$payloadBytes = $null
$previousToken = $null
$mcpExitCode = 1
try {
  if ($PSVersionTable.PSEdition -ne 'Desktop' -or $PSVersionTable.PSVersion.Major -ne 5 -or $PSVersionTable.PSVersion.Minor -lt 1) {
    throw 'The authenticated MCP launcher requires Windows PowerShell 5.1.'
  }
  if ($args.Count -lt 3) { throw 'The authenticated MCP launcher arguments are incomplete.' }
  $credentialPath = [System.IO.Path]::GetFullPath([string]$args[0])
  $mcpArguments = @($args | Select-Object -Skip 1 | ForEach-Object { [string]$_ })
  if ($mcpArguments[0] -cne 'mcp') { throw 'The authenticated launcher only accepts the ThreadPack MCP server command.' }
  Assert-PrivateCredentialAcl -Path ([System.IO.Path]::GetDirectoryName($credentialPath)) -RequireDirectory $true
  Assert-PrivateCredentialAcl -Path $credentialPath -RequireDirectory $false
  $protected = (Get-Content -LiteralPath $credentialPath -Raw).Trim()
  Add-Type -AssemblyName System.Security
  $protectedBytes = [Convert]::FromBase64String($protected)
  $payloadBytes = [System.Security.Cryptography.ProtectedData]::Unprotect($protectedBytes, $null,
    [System.Security.Cryptography.DataProtectionScope]::CurrentUser)
  $payloadText = [System.Text.UTF8Encoding]::new($false, $true).GetString($payloadBytes)
  $payload = $payloadText | ConvertFrom-Json
  if (($payload.format -ne 'threadpack_dpapi_mcp_credential') -or
    ($payload.version -ne 2) -or
    ($payload.clientId -notmatch '^[a-z0-9][a-z0-9._-]{0,63}$') -or
    ($payload.projectId -notmatch '^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$') -or
    ($payload.tokenEnvironment -notmatch '^THREADPACK_[A-Z0-9_]{1,54}$') -or
    ($payload.token -notmatch '^[A-Za-z0-9_-]{43}$') -or
    ($payload.backupPath -notmatch '^[A-Za-z]:\\') -or
    ($payload.registryPath -notmatch '^[A-Za-z]:\\') -or
    ($payload.launcherPath -ne [System.IO.Path]::GetFullPath($PSCommandPath)) -or
    ($payload.launcherSha256 -notmatch '^[a-f0-9]{64}$') -or
    ($payload.runtimePath -notmatch '^[A-Za-z]:\\') -or
    ($payload.runtimeSha256 -notmatch '^[a-f0-9]{64}$') -or
    ($payload.cliPath -notmatch '^[A-Za-z]:\\') -or
    ($payload.cliSha256 -notmatch '^[a-f0-9]{64}$')) {
    throw 'The encrypted MCP credential payload is invalid.'
  }
  if ((Get-UniqueOptionValue -Arguments $mcpArguments -Option '--client-id') -cne $payload.clientId -or
    (Get-UniqueOptionValue -Arguments $mcpArguments -Option '--project-id') -cne $payload.projectId -or
    (Get-UniqueOptionValue -Arguments $mcpArguments -Option '--client-token-env') -cne $payload.tokenEnvironment) {
    throw 'The MCP launcher arguments do not match the encrypted client credential.'
  }
  $backupPath = [System.IO.Path]::GetFullPath([string]$payload.backupPath)
  $registryPath = [System.IO.Path]::GetFullPath([string]$payload.registryPath)
  if ((Get-UniqueOptionValue -Arguments $mcpArguments -Option '--backup') -cne $backupPath -or
    (Get-UniqueOptionValue -Arguments $mcpArguments -Option '--client-registry') -cne $registryPath) {
    throw 'The MCP launcher data paths do not match the encrypted client credential.'
  }
  $nodePath = [System.IO.Path]::GetFullPath([string]$payload.runtimePath)
  $cliPath = [System.IO.Path]::GetFullPath([string]$payload.cliPath)
  foreach ($path in @($nodePath, $cliPath, $PSCommandPath)) {
    Assert-NoReparseAncestors -Path $path
    if (-not (Test-Path -LiteralPath $path -PathType Leaf)) { throw 'The bundled ThreadPack MCP runtime is unavailable.' }
  }
  foreach ($path in @($backupPath, $registryPath)) {
    Assert-NoReparseAncestors -Path $path
  }
  if (((Get-ThreadPackSha256 -Path $PSCommandPath) -ne $payload.launcherSha256) -or
    ((Get-ThreadPackSha256 -Path $nodePath) -ne $payload.runtimeSha256) -or
    ((Get-ThreadPackSha256 -Path $cliPath) -ne $payload.cliSha256)) {
    throw 'A ThreadPack MCP launcher or runtime file changed after client setup.'
  }
  if (-not (Test-Path -LiteralPath $nodePath -PathType Leaf) -or -not (Test-Path -LiteralPath $cliPath -PathType Leaf)) {
    throw 'The bundled ThreadPack Node runtime is unavailable.'
  }
  if (-not (Test-Path -LiteralPath $backupPath -PathType Leaf)) { throw 'The bound ThreadPack backup is unavailable.' }

  $processInfo = [System.Diagnostics.ProcessStartInfo]::new()
  $processInfo.FileName = $nodePath
  $processInfo.WorkingDirectory = $PSScriptRoot
  $processInfo.UseShellExecute = $false
  $nativeArguments = @($cliPath) + $mcpArguments
  $processInfo.Arguments = (($nativeArguments | ForEach-Object { ConvertTo-NativeArgument -Value ([string]$_) }) -join ' ')
  $processInfo.EnvironmentVariables[[string]$payload.tokenEnvironment] = [string]$payload.token
  $process = [System.Diagnostics.Process]::new()
  $process.StartInfo = $processInfo
  if (-not $process.Start()) { throw 'The bundled ThreadPack MCP process could not be started.' }
  $process.WaitForExit()
  $mcpExitCode = $process.ExitCode
} catch {
  [Console]::Error.WriteLine('ThreadPack authenticated MCP launcher failed. Check the local credential, client scope, registry ACL and bundled runtime.')
  exit 1
} finally {
  if ($process -and -not $process.HasExited) { $process.Kill() }
  if ($process) { $process.Dispose() }
  if ($protectedBytes) { [Array]::Clear($protectedBytes, 0, $protectedBytes.Length) }
  if ($payloadBytes) { [Array]::Clear($payloadBytes, 0, $payloadBytes.Length) }
  $payload = $null
  $payloadText = $null
  $protected = $null
}
exit $mcpExitCode
