param(
  [string]$VerifiedBuildSnapshot = 'docs/release/evidence/ultimate-stage8/evidence-message-pagination-20261208/build-source-after-run-1.json',
  [string]$VerifiedPreviewIdentity = 'docs/release/evidence/ultimate-stage8/evidence-message-pagination-20261208/production-preview-identity.json'
)

$ErrorActionPreference = 'Stop'
$paginationWorkspace = (Get-Location).Path
$paginationEvidence = Join-Path $paginationWorkspace 'docs/release/evidence/ultimate-stage8/evidence-message-pagination-20261208'
$paginationRunId = 'run-1'
$paginationOutput = Join-Path $paginationEvidence "browser-output-$paginationRunId"
$paginationExecutionPath = Join-Path $paginationEvidence "browser-execution-$paginationRunId.json"
$paginationReservedPaths = @(
  $paginationOutput, $paginationExecutionPath,
  (Join-Path $paginationEvidence "browser-source-before-$paginationRunId.json"),
  (Join-Path $paginationEvidence "browser-source-after-$paginationRunId.json"),
  (Join-Path $paginationEvidence "browser-results-$paginationRunId.json"),
  (Join-Path $paginationEvidence "browser-$paginationRunId.stdout.txt"),
  (Join-Path $paginationEvidence "browser-$paginationRunId.stderr.txt")
)
if (@($paginationReservedPaths | Where-Object { Test-Path -LiteralPath $_ }).Count -gt 0) {
  throw 'Pagination browser-run evidence already exists. Preserve it before planning any later run.'
}
$paginationVerifiedInputs = Get-Content -LiteralPath $VerifiedBuildSnapshot -Raw | ConvertFrom-Json
$paginationPreviewIdentity = Get-Content -LiteralPath $VerifiedPreviewIdentity -Raw | ConvertFrom-Json
if (-not $paginationVerifiedInputs.inputs -or -not $paginationPreviewIdentity.servedHtmlSha256) {
  throw 'Verified build inputs[] and production preview servedHtmlSha256 are required.'
}
$paginationRelativePaths = @($paginationVerifiedInputs.inputs.path) + @(
  'tests/browser/project-evidence-message-pagination.spec.ts',
  'playwright.config.ts',
  'docs/release/evidence/ultimate-stage8/evidence-message-pagination-20261208/browser-playwright-run-1.config.ts',
  'docs/release/evidence/ultimate-stage8/evidence-message-pagination-20261208/browser-execute-run-1.ps1',
  'dist/index.html',
  'dist-cli/threadpack.mjs'
) | Select-Object -Unique

function Get-PaginationRunSnapshot {
  $paginationFiles = foreach ($paginationRelativePath in $paginationRelativePaths) {
    $paginationAbsolutePath = Join-Path $paginationWorkspace $paginationRelativePath
    $paginationFile = Get-Item -LiteralPath $paginationAbsolutePath
    [ordered]@{
      path = $paginationRelativePath
      bytes = $paginationFile.Length
      sha256 = (Get-FileHash -LiteralPath $paginationAbsolutePath -Algorithm SHA256).Hash.ToLowerInvariant()
    }
  }
  $paginationHttpClient = [System.Net.Http.HttpClient]::new()
  try {
    $paginationServedBytes = $paginationHttpClient.GetByteArrayAsync('http://127.0.0.1:4367/').GetAwaiter().GetResult()
  } finally { $paginationHttpClient.Dispose() }
  $paginationSha = [System.Security.Cryptography.SHA256]::Create()
  try {
    $paginationServedHash = [Convert]::ToHexString($paginationSha.ComputeHash($paginationServedBytes)).ToLowerInvariant()
  } finally { $paginationSha.Dispose() }
  return [ordered]@{
    recordedAt = [DateTimeOffset]::Now.ToString('o')
    head = (& git rev-parse HEAD).Trim()
    branch = (& git branch --show-current).Trim()
    scope = 'Verified integrated-build inputs, pagination spec, base/isolated Playwright configuration, runner and HTML/CLI. Preview bytes fetched from port 4367. Not an exhaustive dependency inventory.'
    files = @($paginationFiles)
    preview = [ordered]@{ url = 'http://127.0.0.1:4367/'; bytes = $paginationServedBytes.Length; sha256 = $paginationServedHash }
  }
}

$paginationBefore = Get-PaginationRunSnapshot
$paginationBefore | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $paginationEvidence "browser-source-before-$paginationRunId.json") -Encoding utf8
if ($paginationBefore.preview.sha256 -ne $paginationPreviewIdentity.servedHtmlSha256) {
  throw 'The reused preview no longer matches the verified production preview identity.'
}
if ($paginationBefore.head -ne $paginationVerifiedInputs.head -or $paginationBefore.branch -ne $paginationVerifiedInputs.branch) {
  throw 'Candidate HEAD or branch drifted from the verified integrated build.'
}
$paginationBuiltHtml = $paginationBefore.files | Where-Object { $_.path -eq 'dist/index.html' }
if ($paginationBefore.preview.sha256 -ne $paginationBuiltHtml.sha256 -or $paginationBefore.preview.bytes -ne $paginationBuiltHtml.bytes) {
  throw 'The reused production preview differs from the current local built HTML bytes.'
}
foreach ($paginationExpectedInput in $paginationVerifiedInputs.inputs) {
  $paginationActualInput = $paginationBefore.files | Where-Object { $_.path -eq $paginationExpectedInput.path }
  if ($paginationActualInput.sha256 -ne $paginationExpectedInput.sha256 -or $paginationActualInput.bytes -ne $paginationExpectedInput.bytes) {
    throw "A verified build input drifted: $($paginationExpectedInput.path)"
  }
}
$env:THREADPACK_TEST_PORT = '4367'
$env:THREADPACK_BROWSER = 'chromium'
$env:PLAYWRIGHT_JSON_OUTPUT_FILE = Join-Path $paginationEvidence "browser-results-$paginationRunId.json"
$env:CI = ''
$paginationStarted = [DateTimeOffset]::Now
$paginationTimer = [System.Diagnostics.Stopwatch]::StartNew()
$paginationHadNoCopyPrompt = Test-Path -LiteralPath 'Env:\PLAYWRIGHT_NO_COPY_PROMPT'
$paginationPreviousNoCopyPrompt = $env:PLAYWRIGHT_NO_COPY_PROMPT
try {
  # Installed Playwright omits automatic failure page snapshots when this is set.
  # Its default error-context aria snapshot includes sensitive input values.
  $env:PLAYWRIGHT_NO_COPY_PROMPT = '1'
  & 'E:\node\npx.ps1' playwright test project-evidence-message-pagination.spec.ts --config (Join-Path $paginationEvidence 'browser-playwright-run-1.config.ts') --project=chromium --workers=1 --retries=0 --reporter=list,json --output $paginationOutput 1> (Join-Path $paginationEvidence "browser-$paginationRunId.stdout.txt") 2> (Join-Path $paginationEvidence "browser-$paginationRunId.stderr.txt")
  $paginationExitCode = $LASTEXITCODE
} finally {
  if ($paginationHadNoCopyPrompt) {
    $env:PLAYWRIGHT_NO_COPY_PROMPT = $paginationPreviousNoCopyPrompt
  } else {
    Remove-Item -LiteralPath 'Env:\PLAYWRIGHT_NO_COPY_PROMPT' -ErrorAction SilentlyContinue
  }
}
$paginationTimer.Stop()
$paginationAfter = Get-PaginationRunSnapshot
$paginationAfter | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $paginationEvidence "browser-source-after-$paginationRunId.json") -Encoding utf8
$paginationComparisons = foreach ($paginationExpectedFile in $paginationBefore.files) {
  $paginationActualFile = $paginationAfter.files | Where-Object { $_.path -eq $paginationExpectedFile.path }
  [ordered]@{
    path = $paginationExpectedFile.path
    unchanged = ($paginationExpectedFile.sha256 -eq $paginationActualFile.sha256 -and $paginationExpectedFile.bytes -eq $paginationActualFile.bytes)
    beforeSha256 = $paginationExpectedFile.sha256
    afterSha256 = $paginationActualFile.sha256
  }
}
$paginationExecution = [ordered]@{
  startedAt = $paginationStarted.ToString('o')
  finishedAt = [DateTimeOffset]::Now.ToString('o')
  durationSeconds = $paginationTimer.Elapsed.TotalSeconds
  exitCode = $paginationExitCode
  command = 'npx playwright test project-evidence-message-pagination.spec.ts --config docs/release/evidence/ultimate-stage8/evidence-message-pagination-20261208/browser-playwright-run-1.config.ts --project=chromium --workers=1 --retries=0 --reporter=list,json --output docs/release/evidence/ultimate-stage8/evidence-message-pagination-20261208/browser-output-run-1'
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
  failureSnapshotControlRestored = ((Test-Path -LiteralPath 'Env:\PLAYWRIGHT_NO_COPY_PROMPT') -eq $paginationHadNoCopyPrompt -and $env:PLAYWRIGHT_NO_COPY_PROMPT -ceq $paginationPreviousNoCopyPrompt)
  headUnchanged = ($paginationBefore.head -eq $paginationAfter.head)
  verifiedBuildInputCount = @($paginationVerifiedInputs.inputs).Count
  recordedFileCount = @($paginationBefore.files).Count
  allRecordedFilesUnchanged = (@($paginationComparisons | Where-Object { -not $_.unchanged }).Count -eq 0)
  servedPreviewUnchanged = ($paginationBefore.preview.sha256 -eq $paginationAfter.preview.sha256 -and $paginationBefore.preview.bytes -eq $paginationAfter.preview.bytes)
  hashComparison = @($paginationComparisons)
}
$paginationExecution | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $paginationExecutionPath -Encoding utf8
[pscustomobject]$paginationExecution | Select-Object startedAt, finishedAt, durationSeconds, exitCode, allRecordedFilesUnchanged, servedPreviewUnchanged | ConvertTo-Json
Get-Content -LiteralPath (Join-Path $paginationEvidence "browser-$paginationRunId.stdout.txt") -Tail 80
Get-Content -LiteralPath (Join-Path $paginationEvidence "browser-$paginationRunId.stderr.txt") -Tail 40
exit $paginationExitCode
