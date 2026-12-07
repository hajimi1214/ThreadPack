param(
  [Parameter(Mandatory = $true)][string]$HtmlPath,
  [Parameter(Mandatory = $true)][ValidatePattern('^[a-fA-F0-9]{64}$')][string]$HtmlSha256,
  [Parameter(Mandatory = $true)][string]$ManifestPath,
  [Parameter(Mandatory = $true)][ValidatePattern('^[a-fA-F0-9]{64}$')][string]$ManifestSha256,
  [Parameter(Mandatory = $true)][ValidatePattern('^[a-fA-F0-9]{40}$')][string]$ExpectedSourceCommit
)

$ErrorActionPreference = 'Stop'
$offlineTaskEvidence = (Resolve-Path -LiteralPath $PSScriptRoot).Path
$offlineTaskWorkspace = (Resolve-Path -LiteralPath (Join-Path $offlineTaskEvidence '../../../../..')).Path
$offlineTaskHtml = (Get-Item -LiteralPath $HtmlPath).FullName
$offlineTaskManifest = (Get-Item -LiteralPath $ManifestPath).FullName
$offlineTaskWorkspacePrefix = $offlineTaskWorkspace.TrimEnd('\', '/') + [IO.Path]::DirectorySeparatorChar
if ($offlineTaskHtml.StartsWith($offlineTaskWorkspacePrefix, [StringComparison]::OrdinalIgnoreCase)) {
  throw 'The product HTML must be copied to an independent directory outside the repository.'
}
if ([IO.Path]::GetExtension($offlineTaskHtml) -ne '.html') { throw 'A standalone candidate HTML file is required.' }
if ((Get-Item -LiteralPath $offlineTaskHtml).LinkType) { throw 'Use a regular independent HTML file, not a symbolic link.' }
$offlineTaskPackageManifest = Get-Content -LiteralPath $offlineTaskManifest -Raw | ConvertFrom-Json
if ($offlineTaskPackageManifest.format -ne 'threadpack_local_candidate' -or $offlineTaskPackageManifest.source.commit -cne $ExpectedSourceCommit) {
  throw 'The manifest does not match the exact authorized candidate commit.'
}
$offlineTaskHtmlInfo = Get-Item -LiteralPath $offlineTaskHtml
$offlineTaskHtmlHash = (Get-FileHash -LiteralPath $offlineTaskHtml -Algorithm SHA256).Hash.ToLowerInvariant()
$offlineTaskManifestHash = (Get-FileHash -LiteralPath $offlineTaskManifest -Algorithm SHA256).Hash.ToLowerInvariant()
if ($offlineTaskHtmlHash -ne $HtmlSha256.ToLowerInvariant() -or $offlineTaskManifestHash -ne $ManifestSha256.ToLowerInvariant()) {
  throw 'A supplied package or manifest hash does not match the actual bytes.'
}
$offlineTaskManifestArtifact = @($offlineTaskPackageManifest.files | Where-Object { $_.name -ceq $offlineTaskHtmlInfo.Name })
if ($offlineTaskManifestArtifact.Count -ne 1 -or $offlineTaskManifestArtifact[0].sha256 -ne $offlineTaskHtmlHash -or $offlineTaskManifestArtifact[0].bytes -ne $offlineTaskHtmlInfo.Length) {
  throw 'The standalone HTML bytes do not match the artifact entry in the candidate manifest.'
}
$offlineTaskPaths = [ordered]@{
  binding = Join-Path $offlineTaskEvidence 'offline-binding-run-1.json'
  before = Join-Path $offlineTaskEvidence 'offline-input-before-run-1.json'
  after = Join-Path $offlineTaskEvidence 'offline-input-after-run-1.json'
  execution = Join-Path $offlineTaskEvidence 'offline-execution-run-1.json'
  report = Join-Path $offlineTaskEvidence 'offline-results-run-1.json'
  stdout = Join-Path $offlineTaskEvidence 'offline-run-1.stdout.txt'
  stderr = Join-Path $offlineTaskEvidence 'offline-run-1.stderr.txt'
  local = Join-Path $offlineTaskEvidence 'local-run-1'
  playwright = Join-Path $offlineTaskEvidence 'playwright-output-run-1'
}
if (@($offlineTaskPaths.Values | Where-Object { Test-Path -LiteralPath $_ }).Count) {
  throw 'Run1 evidence already exists. Preserve it; this runner will not overwrite or automatically retry it.'
}
foreach ($offlineTaskOutput in $offlineTaskPaths.Values) {
  $offlineTaskResolvedOutput = [IO.Path]::GetFullPath($offlineTaskOutput)
  if (-not $offlineTaskResolvedOutput.StartsWith($offlineTaskEvidence + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'A planned evidence output escaped the authorized evidence directory.'
  }
}
$offlineTaskInputPaths = @(
  (Join-Path $offlineTaskEvidence 'offline-browser.spec.ts'),
  (Join-Path $offlineTaskEvidence 'offline-playwright.config.ts'),
  $PSCommandPath,
  $offlineTaskHtml,
  $offlineTaskManifest
)
function Get-OfflineTaskSnapshot {
  return [ordered]@{
    recordedAt = [DateTimeOffset]::Now.ToString('o')
    files = @($offlineTaskInputPaths | ForEach-Object {
      $offlineTaskFile = Get-Item -LiteralPath $_
      [ordered]@{ path = $offlineTaskFile.FullName; bytes = $offlineTaskFile.Length;
        sha256 = (Get-FileHash -LiteralPath $_ -Algorithm SHA256).Hash.ToLowerInvariant() }
    })
  }
}
$offlineTaskBefore = Get-OfflineTaskSnapshot
$offlineTaskBefore | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $offlineTaskPaths.before -Encoding utf8
$offlineTaskBinding = [ordered]@{
  htmlPath = $offlineTaskHtml
  htmlSha256 = $offlineTaskHtmlHash
  manifestPath = $offlineTaskManifest
  manifestSha256 = $offlineTaskManifestHash
  expectedSourceCommit = $ExpectedSourceCommit
}
$offlineTaskBinding | ConvertTo-Json | Set-Content -LiteralPath $offlineTaskPaths.binding -Encoding utf8
New-Item -ItemType Directory -Path $offlineTaskPaths.local | Out-Null
$offlineTaskEnvironment = [ordered]@{}
foreach ($offlineTaskName in @('PLAYWRIGHT_NO_COPY_PROMPT', 'PLAYWRIGHT_JSON_OUTPUT_FILE', 'THREADPACK_OFFLINE_BINDING', 'THREADPACK_OFFLINE_LOCAL_OUTPUT', 'CI')) {
  $offlineTaskEnvironment[$offlineTaskName] = [ordered]@{
    existed = Test-Path -LiteralPath "Env:\$offlineTaskName"
    value = [Environment]::GetEnvironmentVariable($offlineTaskName, 'Process')
  }
}
$offlineTaskStarted = [DateTimeOffset]::Now
$offlineTaskTimer = [Diagnostics.Stopwatch]::StartNew()
$offlineTaskExitCode = 1
$offlineTaskInvocationError = $null
Push-Location -LiteralPath $offlineTaskWorkspace
try {
  # Installed Playwright omits automatic failure page snapshots with this flag.
  $env:PLAYWRIGHT_NO_COPY_PROMPT = '1'
  $env:PLAYWRIGHT_JSON_OUTPUT_FILE = $offlineTaskPaths.report
  $env:THREADPACK_OFFLINE_BINDING = $offlineTaskPaths.binding
  $env:THREADPACK_OFFLINE_LOCAL_OUTPUT = $offlineTaskPaths.local
  $env:CI = ''
  & 'E:\node\npx.ps1' playwright test --config (Join-Path $offlineTaskEvidence 'offline-playwright.config.ts') --project=chromium --workers=1 --retries=0 --output $offlineTaskPaths.playwright 1> $offlineTaskPaths.stdout 2> $offlineTaskPaths.stderr
  $offlineTaskExitCode = $LASTEXITCODE
} catch {
  $offlineTaskInvocationError = $_.Exception.GetType().Name
} finally {
  Pop-Location
  foreach ($offlineTaskName in $offlineTaskEnvironment.Keys) {
    if ($offlineTaskEnvironment[$offlineTaskName].existed) {
      [Environment]::SetEnvironmentVariable($offlineTaskName, $offlineTaskEnvironment[$offlineTaskName].value, 'Process')
    } else {
      Remove-Item -LiteralPath "Env:\$offlineTaskName" -ErrorAction SilentlyContinue
    }
  }
}
$offlineTaskTimer.Stop()
$offlineTaskAfter = Get-OfflineTaskSnapshot
$offlineTaskAfter | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $offlineTaskPaths.after -Encoding utf8
$offlineTaskStable = ($offlineTaskBefore.files | ConvertTo-Json -Compress -Depth 5) -ceq ($offlineTaskAfter.files | ConvertTo-Json -Compress -Depth 5)
$offlineTaskEnvironmentRestored = $true
foreach ($offlineTaskName in $offlineTaskEnvironment.Keys) {
  if ((Test-Path -LiteralPath "Env:\$offlineTaskName") -ne $offlineTaskEnvironment[$offlineTaskName].existed -or
    [Environment]::GetEnvironmentVariable($offlineTaskName, 'Process') -cne $offlineTaskEnvironment[$offlineTaskName].value) {
    $offlineTaskEnvironmentRestored = $false
  }
}
$offlineTaskExecution = [ordered]@{
  startedAt = $offlineTaskStarted.ToString('o')
  finishedAt = [DateTimeOffset]::Now.ToString('o')
  durationSeconds = $offlineTaskTimer.Elapsed.TotalSeconds
  exitCode = $offlineTaskExitCode
  invocationErrorType = $offlineTaskInvocationError
  sourceCommit = $ExpectedSourceCommit
  htmlSha256 = $offlineTaskHtmlHash
  manifestSha256 = $offlineTaskManifestHash
  recordedFileCount = $offlineTaskBefore.files.Count
  allRecordedFilesUnchanged = $offlineTaskStable
  allControlledEnvironmentRestored = $offlineTaskEnvironmentRestored
  protocol = 'file:'
  browser = 'chromium'
  workers = 1
  retries = 0
  contexts = 'Two fresh nonpersistent contexts with offline=true; B empty before restore.'
  webServer = $false
  buildInvoked = $false
  sourceImportsInHarness = $false
  productPage = 'Only the candidate HTML outside the source repository; no product dependency on source or node_modules.'
  provider = 'None; synthetic ordinary conversation imports and actual backup download only.'
  failureSnapshotsDisabled = $true
  failureSnapshotControl = 'PLAYWRIGHT_NO_COPY_PROMPT=1 for the child, then previous state restored in finally.'
  trace = 'off'
  screenshot = 'off'
  localOnlyArtifacts = 'local-run-1 contains synthetic backup and raw browser records/diagnostics. Review before selectively staging top-level text evidence.'
  evidence = $offlineTaskPaths
}
$offlineTaskExecution | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $offlineTaskPaths.execution -Encoding utf8
$offlineTaskExecution | Select-Object exitCode, durationSeconds, allRecordedFilesUnchanged, allControlledEnvironmentRestored | ConvertTo-Json
Get-Content -LiteralPath $offlineTaskPaths.stdout -Tail 30 -ErrorAction SilentlyContinue
Get-Content -LiteralPath $offlineTaskPaths.stderr -Tail 15 -ErrorAction SilentlyContinue
if ($offlineTaskExitCode -eq 0 -and (-not $offlineTaskStable -or -not $offlineTaskEnvironmentRestored)) { exit 2 }
exit $offlineTaskExitCode
