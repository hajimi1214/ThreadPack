[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)][string]$ProjectId,
  [Parameter(Mandatory = $true)][string]$BackupPath,
  [string]$ClientId = 'workbuddy',
  [string]$InboxPath,
  [string]$ConnectionLogPath,
  [ValidatePattern('^THREADPACK_[A-Z0-9_]{1,54}$')][string]$TokenEnvironment = 'THREADPACK_CLIENT_TOKEN',
  [string]$DataDirectory = (Join-Path $env:USERPROFILE '.threadpack-mcp\portable'),
  [ValidateSet('json', 'toml')][string]$Format = 'json',
  [switch]$AllowCandidateUpdates,
  [switch]$AllowTaskCoordination,
  [switch]$VerifyLauncher,
  [ValidatePattern('^[a-f0-9]{64}$')][string]$PreviousSourceVersion,
  [ValidateLength(1, 200)][string]$ExpectedConfirmedFactId,
  [switch]$RequireSourceChange
)

$ErrorActionPreference = 'Stop'
$identity = [System.Security.Principal.WindowsIdentity]::GetCurrent()
$currentSid = $identity.User
$systemSid = [System.Security.Principal.SecurityIdentifier]::new('S-1-5-18')
$administratorsSid = [System.Security.Principal.SecurityIdentifier]::new('S-1-5-32-544')
$allowedSids = @($currentSid.Value, $systemSid.Value, $administratorsSid.Value)
$dataRoot = [System.IO.Path]::GetFullPath($DataDirectory)
$credentialsDirectory = Join-Path $dataRoot 'credentials'
$registryPath = Join-Path $dataRoot 'clients.json'
$credentialPath = Join-Path $credentialsDirectory ($ClientId + '.dpapi')
$launcherSourcePath = Join-Path $PSScriptRoot 'Run-ThreadPack-Mcp.ps1'
$nodePath = Join-Path $PSScriptRoot 'node.exe'
$cliPath = Join-Path $PSScriptRoot 'threadpack.mjs'
$clientLauncherPath = Join-Path $credentialsDirectory ('Run-' + $ClientId + '-ThreadPack-Mcp.ps1')
$issued = $false
$issueAttempted = $false
$completed = $false
$token = $null
$credentialCreated = $false
$launcherCreated = $false

function Assert-NoReparseAncestors {
  param([Parameter(Mandatory = $true)][string]$Path)
  $current = [System.IO.Path]::GetFullPath($Path)
  while ($true) {
    if (Test-Path -LiteralPath $current) {
      $item = Get-Item -LiteralPath $current -Force
      if (($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) {
        throw 'The MCP credential path cannot contain symbolic links or junctions.'
      }
    }
    $parent = [System.IO.Path]::GetDirectoryName($current)
    if (-not $parent -or $parent -eq $current) { break }
    $current = $parent
  }
}

function Assert-ThreadPackPrivateAcl {
  param([Parameter(Mandatory = $true)][string]$Path, [Parameter(Mandatory = $true)][bool]$RequireDirectory)
  Assert-NoReparseAncestors -Path $Path
  $item = Get-Item -LiteralPath $Path -Force
  if ($RequireDirectory -ne $item.PSIsContainer) { throw 'The MCP credential path has an unexpected file type.' }
  $acl = if ($RequireDirectory) { [System.IO.Directory]::GetAccessControl($Path) } else { [System.IO.File]::GetAccessControl($Path) }
  if (-not $acl.AreAccessRulesProtected -or $acl.GetOwner([System.Security.Principal.SecurityIdentifier]).Value -ne $currentSid.Value) {
    throw 'The MCP credential path is not owned and protected by the current Windows user.'
  }
  foreach ($rule in $acl.Access) {
    $sid = $rule.IdentityReference.Translate([System.Security.Principal.SecurityIdentifier]).Value
    if ($rule.AccessControlType -eq [System.Security.AccessControl.AccessControlType]::Allow -and $sid -notin $allowedSids) {
      throw 'The MCP credential path grants access to an unexpected Windows principal.'
    }
  }
  foreach ($sid in $allowedSids) {
    $matchingRules = @($acl.Access | Where-Object {
      $_.AccessControlType -eq [System.Security.AccessControl.AccessControlType]::Allow -and $_.IdentityReference.Translate([System.Security.Principal.SecurityIdentifier]).Value -eq $sid
    })
    if ($matchingRules.Count -eq 0) { throw 'The MCP credential path is missing a required Windows access rule.' }
  }
}

function Set-ThreadPackPrivateAcl {
  param([Parameter(Mandatory = $true)][string]$Path)
  Assert-NoReparseAncestors -Path $Path
  $isDirectory = [System.IO.Directory]::Exists($Path)
  $acl = if ($isDirectory) { [System.IO.Directory]::GetAccessControl($Path) } else { [System.IO.File]::GetAccessControl($Path) }
  $acl.SetAccessRuleProtection($true, $false)
  foreach ($rule in @($acl.Access)) { [void]$acl.RemoveAccessRuleSpecific($rule) }
  foreach ($sid in @($currentSid, $systemSid, $administratorsSid)) {
    $rights = [System.Security.AccessControl.FileSystemRights]::FullControl
    if ($isDirectory) {
      $inheritance = [System.Security.AccessControl.InheritanceFlags]::ContainerInherit -bor [System.Security.AccessControl.InheritanceFlags]::ObjectInherit
      $rule = [System.Security.AccessControl.FileSystemAccessRule]::new($sid, $rights, $inheritance,
        [System.Security.AccessControl.PropagationFlags]::None, [System.Security.AccessControl.AccessControlType]::Allow)
    } else {
      $rule = [System.Security.AccessControl.FileSystemAccessRule]::new($sid, $rights, [System.Security.AccessControl.AccessControlType]::Allow)
    }
    [void]$acl.AddAccessRule($rule)
  }
  if ($isDirectory) { [System.IO.Directory]::SetAccessControl($Path, $acl) } else { [System.IO.File]::SetAccessControl($Path, $acl) }
  Assert-ThreadPackPrivateAcl -Path $Path -RequireDirectory $isDirectory
}

function Initialize-ThreadPackPrivateDirectory {
  param([Parameter(Mandatory = $true)][string]$Path)
  if (Test-Path -LiteralPath $Path) {
    Assert-ThreadPackPrivateAcl -Path $Path -RequireDirectory $true
    return
  }
  New-Item -ItemType Directory -Path $Path -ErrorAction Stop | Out-Null
  Set-ThreadPackPrivateAcl -Path $Path
}

function Invoke-RegistryCommand {
  param([Parameter(Mandatory = $true)][string[]]$Arguments)
  $output = & $nodePath $cliPath @Arguments 2>$null
  if ($LASTEXITCODE -ne 0) { throw 'The secure MCP client registry operation failed. No token was printed.' }
  try { return (($output -join [Environment]::NewLine) | ConvertFrom-Json) }
  catch { throw 'The MCP client registry returned an invalid response. No token was printed.' }
}

function ConvertTo-TomlString {
  param([Parameter(Mandatory = $true)][string]$Value)
  return (ConvertTo-Json -InputObject $Value -Compress)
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

try {
  if ((-not [Environment]::Is64BitOperatingSystem) -or ($PSVersionTable.PSEdition -ne 'Desktop') -or ($PSVersionTable.PSVersion.Major -ne 5) -or ($PSVersionTable.PSVersion.Minor -lt 1)) {
    throw 'The authenticated MCP setup requires Windows PowerShell 5.1 on Windows.'
  }
  if (($PreviousSourceVersion -or $ExpectedConfirmedFactId -or $RequireSourceChange) -and -not $VerifyLauncher) {
    throw 'Source-version and confirmed-fact assertions require -VerifyLauncher.'
  }
  if ($RequireSourceChange -and -not $PreviousSourceVersion) {
    throw 'RequireSourceChange needs a previous source version.'
  }
  if ($ClientId -notmatch '^[a-z0-9][a-z0-9._-]{0,63}$') { throw 'Use a lowercase client ID containing letters, numbers, dots, underscores or hyphens.' }
  if ($ProjectId -notmatch '^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$') { throw 'The project ID is invalid.' }
  $dataRootName = [System.IO.Path]::GetPathRoot($dataRoot)
  if ($dataRoot -eq $dataRootName.TrimEnd('\', '/') -or $dataRoot.Length -le $dataRootName.Length) {
    throw 'The MCP credential data directory cannot be a drive root.'
  }
  $resolvedBackupPath = [System.IO.Path]::GetFullPath($BackupPath)
  if (-not (Test-Path -LiteralPath $resolvedBackupPath -PathType Leaf)) { throw 'The selected project backup file does not exist.' }
  Assert-NoReparseAncestors -Path $resolvedBackupPath
  foreach ($path in @($nodePath, $cliPath, $launcherSourcePath)) {
    if (-not (Test-Path -LiteralPath $path -PathType Leaf)) { throw 'The portable MCP runtime or launcher is missing.' }
  }
  if ((Test-Path -LiteralPath $credentialPath) -or (Test-Path -LiteralPath $clientLauncherPath)) {
    throw 'A credential or launcher file already exists for this client. Revoke it and remove the prior launcher or choose a new client ID.'
  }

  Initialize-ThreadPackPrivateDirectory -Path $dataRoot
  Initialize-ThreadPackPrivateDirectory -Path $credentialsDirectory
  if ((Test-Path -LiteralPath $credentialPath) -or (Test-Path -LiteralPath $clientLauncherPath)) {
    throw 'A credential or launcher file already exists for this client. Revoke it and remove the prior launcher or choose a new client ID.'
  }

  $registeredClients = Invoke-RegistryCommand -Arguments @('mcp-client', 'list', '--registry', $registryPath)
  if (@($registeredClients | Where-Object { $_.id -ceq $ClientId }).Count -gt 0) {
    throw 'A registry entry already exists for this client ID. Revoke it or choose a new client ID.'
  }

  Copy-Item -LiteralPath $launcherSourcePath -Destination $clientLauncherPath
  $launcherCreated = $true
  Set-ThreadPackPrivateAcl -Path $clientLauncherPath
  $launcherHash = Get-ThreadPackSha256 -Path $clientLauncherPath
  $nodeHash = Get-ThreadPackSha256 -Path $nodePath
  $cliHash = Get-ThreadPackSha256 -Path $cliPath

  $issueArguments = @('mcp-client', 'issue', '--registry', $registryPath, '--id', $ClientId, '--project-id', $ProjectId)
  if ($AllowCandidateUpdates) { $issueArguments += '--allow-candidate-updates' }
  if ($AllowTaskCoordination) { $issueArguments += '--allow-task-coordination' }
  $issueAttempted = $true
  $issuedClient = Invoke-RegistryCommand -Arguments $issueArguments
  $issued = $true
  if (($issuedClient.id -ne $ClientId) -or ($issuedClient.projectId -ne $ProjectId) -or ($issuedClient.token -notmatch '^[A-Za-z0-9_-]{43}$')) {
    throw 'The secure MCP client registry response did not match the requested client scope.'
  }
  $token = [string]$issuedClient.token
  $credential = @{
    format = 'threadpack_dpapi_mcp_credential'
    version = 2
    clientId = $ClientId
    projectId = $ProjectId
    tokenEnvironment = $TokenEnvironment
    backupPath = $resolvedBackupPath
    registryPath = $registryPath
    token = $token
    launcherPath = $clientLauncherPath
    launcherSha256 = $launcherHash
    runtimePath = $nodePath
    runtimeSha256 = $nodeHash
    cliPath = $cliPath
    cliSha256 = $cliHash
  } | ConvertTo-Json -Compress
  Add-Type -AssemblyName System.Security
  $plainBytes = [System.Text.UTF8Encoding]::new($false).GetBytes($credential)
  $protectedBytes = [System.Security.Cryptography.ProtectedData]::Protect($plainBytes, $null,
    [System.Security.Cryptography.DataProtectionScope]::CurrentUser)
  $protectedCredential = [Convert]::ToBase64String($protectedBytes)
  $bytes = [System.Text.UTF8Encoding]::new($false).GetBytes($protectedCredential + [Environment]::NewLine)
  $stream = [System.IO.File]::Open($credentialPath, [System.IO.FileMode]::CreateNew, [System.IO.FileAccess]::Write, [System.IO.FileShare]::None)
  $credentialCreated = $true
  try { $stream.Write($bytes, 0, $bytes.Length); $stream.Flush($true) }
  finally { $stream.Dispose() }
  Set-ThreadPackPrivateAcl -Path $credentialPath
  [Array]::Clear($plainBytes, 0, $plainBytes.Length)
  [Array]::Clear($protectedBytes, 0, $protectedBytes.Length)

  $arguments = @('-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', $clientLauncherPath,
    $credentialPath, 'mcp', '--backup', $resolvedBackupPath, '--project-id', $ProjectId,
    '--client-id', $ClientId, '--client-registry', $registryPath, '--client-token-env', $TokenEnvironment)
  if ($InboxPath) { $arguments += @('--inbox', [System.IO.Path]::GetFullPath($InboxPath)) }
  if ($ConnectionLogPath) { $arguments += @('--connection-log', [System.IO.Path]::GetFullPath($ConnectionLogPath)) }
  if ($AllowCandidateUpdates) { $arguments += '--allow-candidate-updates' }
  if ($AllowTaskCoordination) { $arguments += '--allow-task-coordination' }
  $powershellPath = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'

  if ($Format -eq 'json') {
    $configuration = @{ mcpServers = @{ threadpack = @{ command = $powershellPath; args = $arguments } } } | ConvertTo-Json -Depth 5
  } else {
    $tomlArgs = @($arguments | ForEach-Object { ConvertTo-TomlString -Value ([string]$_) }) -join ', '
    $configuration = @('[mcp_servers.threadpack]', 'command = ' + (ConvertTo-TomlString -Value $powershellPath), 'args = [' + $tomlArgs + ']') -join [Environment]::NewLine
  }
  if ($VerifyLauncher) {
    $probeArguments = @('mcp-client', 'probe', '--launcher', $clientLauncherPath,
      '--credential', $credentialPath, '--registry', $registryPath, '--backup', $resolvedBackupPath,
      '--project-id', $ProjectId, '--id', $ClientId, '--client-token-env', $TokenEnvironment)
    if ($AllowCandidateUpdates) { $probeArguments += '--allow-candidate-updates' }
    if ($AllowTaskCoordination) { $probeArguments += '--allow-task-coordination' }
    if ($PreviousSourceVersion) { $probeArguments += @('--previous-source-version', $PreviousSourceVersion) }
    if ($RequireSourceChange) { $probeArguments += '--require-source-change' }
    if ($ExpectedConfirmedFactId) { $probeArguments += @('--expected-confirmed-fact-id', $ExpectedConfirmedFactId) }
    $probeReceipt = Invoke-RegistryCommand -Arguments $probeArguments
    if ($probeReceipt.status -cne 'ready' -or
      $probeReceipt.projectId -cne $ProjectId -or
      $probeReceipt.sourceVersion -notmatch '^[a-f0-9]{64}$' -or
      $probeReceipt.candidateUpdates -ne [bool]$AllowCandidateUpdates -or
      $probeReceipt.taskCoordination -ne [bool]$AllowTaskCoordination -or
      $probeReceipt.localClientPrincipalAuthenticated -ne $true -or
      $probeReceipt.externalClientIdentityVerified -ne $false -or
      $RequireSourceChange -and $probeReceipt.sourceChanged -ne $true -or
      $ExpectedConfirmedFactId -and ($probeReceipt.expectedConfirmedFactId -cne $ExpectedConfirmedFactId -or $probeReceipt.expectedConfirmed -ne $true)) {
      throw 'The authenticated MCP launcher did not verify the selected local project snapshot.'
    }
    [Console]::Error.WriteLine('The authenticated launcher read the selected local snapshot. sourceVersion=' + $probeReceipt.sourceVersion +
      '; candidateUpdates=' + $probeReceipt.candidateUpdates + '; taskCoordination=' + $probeReceipt.taskCoordination +
      '; externalClientIdentityVerified=false.')
  }
  Write-Output $configuration
  $completed = $true
} catch {
  $revokeFailed = $false
  if (($issued -or $issueAttempted) -and -not $completed) {
    if ($issued) {
      try { [void](Invoke-RegistryCommand -Arguments @('mcp-client', 'revoke', '--registry', $registryPath, '--id', $ClientId)) }
      catch { $revokeFailed = $true }
    } else {
      $revokeFailed = $true
    }
  }
  if (-not $revokeFailed -and $credentialCreated -and (Test-Path -LiteralPath $credentialPath)) {
    Remove-Item -LiteralPath $credentialPath -Force -ErrorAction SilentlyContinue
  }
  if (-not $revokeFailed -and $launcherCreated -and (Test-Path -LiteralPath $clientLauncherPath)) {
    Remove-Item -LiteralPath $clientLauncherPath -Force -ErrorAction SilentlyContinue
  }
  if ($revokeFailed) {
    if (-not $credentialCreated -and $launcherCreated -and (Test-Path -LiteralPath $clientLauncherPath)) {
      Remove-Item -LiteralPath $clientLauncherPath -Force -ErrorAction SilentlyContinue
    }
    throw ('Setup failed after issuing client ' + $ClientId + '; automatic revocation could not be confirmed. Run threadpack.cmd mcp-client revoke --registry "' + $registryPath + '" --id ' + $ClientId + '. A DPAPI credential file, if created, remains at "' + $credentialPath + '" for recovery.')
  }
  throw
} finally {
  $token = $null
  $credential = $null
  $protectedCredential = $null
  $plainBytes = $null
  $protectedBytes = $null
  $bytes = $null
}
