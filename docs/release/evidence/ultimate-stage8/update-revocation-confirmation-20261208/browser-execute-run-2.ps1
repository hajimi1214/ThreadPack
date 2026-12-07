param(
  [string]$VerifiedBuildSnapshot = 'docs/release/evidence/ultimate-stage8/update-revocation-confirmation-20261208/build-source-after-run-2.json',
  [string]$VerifiedPreviewIdentity = 'docs/release/evidence/ultimate-stage8/update-revocation-confirmation-20261208/production-preview-identity-run-2.json'
)

$ErrorActionPreference = 'Stop'
$revocationWorkspace = (Get-Location).Path
$revocationEvidence = Join-Path $revocationWorkspace 'docs/release/evidence/ultimate-stage8/update-revocation-confirmation-20261208'
$revocationRunId = 'run-2'
$revocationOutput = Join-Path $revocationEvidence "browser-output-$revocationRunId"
$revocationExecutionPath = Join-Path $revocationEvidence "browser-execution-$revocationRunId.json"
if ((Test-Path -LiteralPath $revocationOutput) -or (Test-Path -LiteralPath $revocationExecutionPath)) {
  throw 'The second revocation browser-run evidence already exists. Preserve it before planning any later run.'
}
$revocationVerifiedInputs = Get-Content -LiteralPath $VerifiedBuildSnapshot -Raw | ConvertFrom-Json
$revocationPreviewIdentity = Get-Content -LiteralPath $VerifiedPreviewIdentity -Raw | ConvertFrom-Json
if (-not $revocationVerifiedInputs.inputs -or -not $revocationPreviewIdentity.servedHtmlSha256) {
  throw 'Verified build inputs[] and production preview servedHtmlSha256 are required.'
}
$revocationRelativePaths = @($revocationVerifiedInputs.inputs.path) + @(
  'tests/browser/project-update-revocation-confirmation.spec.ts',
  'playwright.config.ts',
  'docs/release/evidence/ultimate-stage8/update-revocation-confirmation-20261208/browser-playwright-run-2.config.ts',
  'docs/release/evidence/ultimate-stage8/update-revocation-confirmation-20261208/browser-execute-run-2.ps1',
  'dist/index.html',
  'dist-cli/threadpack.mjs'
) | Select-Object -Unique

function Get-RevocationRunSnapshot {
  $revocationFiles = foreach ($revocationRelativePath in $revocationRelativePaths) {
    $revocationAbsolutePath = Join-Path $revocationWorkspace $revocationRelativePath
    $revocationFile = Get-Item -LiteralPath $revocationAbsolutePath
    [ordered]@{
      path = $revocationRelativePath
      bytes = $revocationFile.Length
      sha256 = (Get-FileHash -LiteralPath $revocationAbsolutePath -Algorithm SHA256).Hash.ToLowerInvariant()
    }
  }
  $revocationHttpClient = [System.Net.Http.HttpClient]::new()
  try {
    $revocationServedBytes = $revocationHttpClient.GetByteArrayAsync('http://127.0.0.1:4367/').GetAwaiter().GetResult()
  } finally { $revocationHttpClient.Dispose() }
  $revocationSha = [System.Security.Cryptography.SHA256]::Create()
  try {
    $revocationServedHash = [Convert]::ToHexString($revocationSha.ComputeHash($revocationServedBytes)).ToLowerInvariant()
  } finally { $revocationSha.Dispose() }
  return [ordered]@{
    recordedAt = [DateTimeOffset]::Now.ToString('o')
    head = (& git rev-parse HEAD).Trim()
    branch = (& git branch --show-current).Trim()
    scope = 'Verified integrated-build inputs, revocation spec, base/isolated Playwright configuration, runner and HTML/CLI. Preview bytes fetched from port 4367. Not an exhaustive dependency inventory.'
    files = @($revocationFiles)
    preview = [ordered]@{ url = 'http://127.0.0.1:4367/'; bytes = $revocationServedBytes.Length; sha256 = $revocationServedHash }
  }
}

$revocationBefore = Get-RevocationRunSnapshot
$revocationBefore | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $revocationEvidence "browser-source-before-$revocationRunId.json") -Encoding utf8
if ($revocationBefore.preview.sha256 -ne $revocationPreviewIdentity.servedHtmlSha256) {
  throw 'The reused preview no longer matches the verified production preview identity.'
}
foreach ($revocationExpectedInput in $revocationVerifiedInputs.inputs) {
  $revocationActualInput = $revocationBefore.files | Where-Object { $_.path -eq $revocationExpectedInput.path }
  if ($revocationActualInput.sha256 -ne $revocationExpectedInput.sha256) {
    throw "A verified build input drifted: $($revocationExpectedInput.path)"
  }
}
$env:THREADPACK_TEST_PORT = '4367'
$env:THREADPACK_BROWSER = 'chromium'
$env:PLAYWRIGHT_JSON_OUTPUT_FILE = Join-Path $revocationEvidence "browser-results-$revocationRunId.json"
$env:CI = ''
$revocationStarted = [DateTimeOffset]::Now
$revocationTimer = [System.Diagnostics.Stopwatch]::StartNew()
$revocationHadNoCopyPrompt = Test-Path -LiteralPath 'Env:\PLAYWRIGHT_NO_COPY_PROMPT'
$revocationPreviousNoCopyPrompt = $env:PLAYWRIGHT_NO_COPY_PROMPT
try {
  # Installed Playwright omits automatic failure page snapshots when this is set.
  # Its default error-context aria snapshot includes sensitive input values.
  $env:PLAYWRIGHT_NO_COPY_PROMPT = '1'
  & 'E:\node\npx.ps1' playwright test project-update-revocation-confirmation.spec.ts --config (Join-Path $revocationEvidence 'browser-playwright-run-2.config.ts') --project=chromium --workers=1 --retries=0 --reporter=list,json --output $revocationOutput 1> (Join-Path $revocationEvidence "browser-$revocationRunId.stdout.txt") 2> (Join-Path $revocationEvidence "browser-$revocationRunId.stderr.txt")
  $revocationExitCode = $LASTEXITCODE
} finally {
  if ($revocationHadNoCopyPrompt) {
    $env:PLAYWRIGHT_NO_COPY_PROMPT = $revocationPreviousNoCopyPrompt
  } else {
    Remove-Item -LiteralPath 'Env:\PLAYWRIGHT_NO_COPY_PROMPT' -ErrorAction SilentlyContinue
  }
}
$revocationTimer.Stop()
$revocationAfter = Get-RevocationRunSnapshot
$revocationAfter | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $revocationEvidence "browser-source-after-$revocationRunId.json") -Encoding utf8
$revocationComparisons = foreach ($revocationExpectedFile in $revocationBefore.files) {
  $revocationActualFile = $revocationAfter.files | Where-Object { $_.path -eq $revocationExpectedFile.path }
  [ordered]@{
    path = $revocationExpectedFile.path
    unchanged = ($revocationExpectedFile.sha256 -eq $revocationActualFile.sha256 -and $revocationExpectedFile.bytes -eq $revocationActualFile.bytes)
    beforeSha256 = $revocationExpectedFile.sha256
    afterSha256 = $revocationActualFile.sha256
  }
}
$revocationExecution = [ordered]@{
  startedAt = $revocationStarted.ToString('o')
  finishedAt = [DateTimeOffset]::Now.ToString('o')
  durationSeconds = $revocationTimer.Elapsed.TotalSeconds
  exitCode = $revocationExitCode
  command = 'npx playwright test project-update-revocation-confirmation.spec.ts --config docs/release/evidence/ultimate-stage8/update-revocation-confirmation-20261208/browser-playwright-run-2.config.ts --project=chromium --workers=1 --retries=0 --reporter=list,json --output docs/release/evidence/ultimate-stage8/update-revocation-confirmation-20261208/browser-output-run-2'
  browser = 'chromium'
  workers = 1
  retries = 0
  port = 4367
  webServerDisabled = $true
  buildInvoked = $false
  provider = 'No provider or real client. Synthetic backup and local IndexedDB only.'
  secretHandling = 'Synthetic local data only, with no credential or provider request. Trace is off and automatic failure page snapshots are omitted for the Playwright subprocess.'
  automaticFailurePageSnapshotDisabled = $true
  failureSnapshotControl = 'PLAYWRIGHT_NO_COPY_PROMPT=1 during the subprocess, with the previous value or absence restored in finally.'
  failureSnapshotControlRestored = ((Test-Path -LiteralPath 'Env:\PLAYWRIGHT_NO_COPY_PROMPT') -eq $revocationHadNoCopyPrompt -and $env:PLAYWRIGHT_NO_COPY_PROMPT -ceq $revocationPreviousNoCopyPrompt)
  headUnchanged = ($revocationBefore.head -eq $revocationAfter.head)
  verifiedBuildInputCount = @($revocationVerifiedInputs.inputs).Count
  recordedFileCount = @($revocationBefore.files).Count
  allRecordedFilesUnchanged = (@($revocationComparisons | Where-Object { -not $_.unchanged }).Count -eq 0)
  servedPreviewUnchanged = ($revocationBefore.preview.sha256 -eq $revocationAfter.preview.sha256 -and $revocationBefore.preview.bytes -eq $revocationAfter.preview.bytes)
  hashComparison = @($revocationComparisons)
}
$revocationExecution | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $revocationExecutionPath -Encoding utf8
[pscustomobject]$revocationExecution | Select-Object startedAt, finishedAt, durationSeconds, exitCode, allRecordedFilesUnchanged, servedPreviewUnchanged | ConvertTo-Json
Get-Content -LiteralPath (Join-Path $revocationEvidence "browser-$revocationRunId.stdout.txt") -Tail 80
Get-Content -LiteralPath (Join-Path $revocationEvidence "browser-$revocationRunId.stderr.txt") -Tail 40
exit $revocationExitCode
