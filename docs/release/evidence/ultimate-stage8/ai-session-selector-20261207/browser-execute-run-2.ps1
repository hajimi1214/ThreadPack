param(
  [string]$VerifiedBuildSnapshot = 'docs/release/evidence/ultimate-stage8/ai-session-selector-20261207/build-source-after-run-2.json',
  [string]$VerifiedPreviewIdentity = 'docs/release/evidence/ultimate-stage8/ai-session-selector-20261207/production-preview-identity-run-2.json'
)

$ErrorActionPreference = 'Stop'
$selectorWorkspace = (Get-Location).Path
$selectorEvidence = Join-Path $selectorWorkspace 'docs/release/evidence/ultimate-stage8/ai-session-selector-20261207'
$selectorRunId = 'run-2'
$selectorOutput = Join-Path $selectorEvidence "browser-output-$selectorRunId"
$selectorExecutionPath = Join-Path $selectorEvidence "browser-execution-$selectorRunId.json"
if ((Test-Path -LiteralPath $selectorOutput) -or (Test-Path -LiteralPath $selectorExecutionPath)) {
  throw 'The second browser-run evidence already exists. Preserve it before planning any later run.'
}
$selectorVerifiedInputs = Get-Content -LiteralPath $VerifiedBuildSnapshot -Raw | ConvertFrom-Json
$selectorPreviewIdentity = Get-Content -LiteralPath $VerifiedPreviewIdentity -Raw | ConvertFrom-Json
if (-not $selectorVerifiedInputs.inputs -or -not $selectorPreviewIdentity.servedHtmlSha256) {
  throw 'Verified build inputs[] and production preview servedHtmlSha256 are required.'
}
$selectorRelativePaths = @($selectorVerifiedInputs.inputs.path) + @(
  'tests/browser/memory-ai-session-selector.spec.ts',
  'playwright.config.ts',
  'docs/release/evidence/ultimate-stage8/ai-session-selector-20261207/browser-playwright-run-2.config.ts',
  'docs/release/evidence/ultimate-stage8/ai-session-selector-20261207/browser-execute-run-2.ps1',
  'dist/index.html',
  'dist-cli/threadpack.mjs'
) | Select-Object -Unique

function Get-SelectorRunSnapshot {
  $selectorFiles = foreach ($selectorRelativePath in $selectorRelativePaths) {
    $selectorAbsolutePath = Join-Path $selectorWorkspace $selectorRelativePath
    $selectorFile = Get-Item -LiteralPath $selectorAbsolutePath
    [ordered]@{
      path = $selectorRelativePath
      bytes = $selectorFile.Length
      sha256 = (Get-FileHash -LiteralPath $selectorAbsolutePath -Algorithm SHA256).Hash.ToLowerInvariant()
    }
  }
  $selectorHttpClient = [System.Net.Http.HttpClient]::new()
  try {
    $selectorServedBytes = $selectorHttpClient.GetByteArrayAsync('http://127.0.0.1:4367/').GetAwaiter().GetResult()
  } finally { $selectorHttpClient.Dispose() }
  $selectorSha = [System.Security.Cryptography.SHA256]::Create()
  try {
    $selectorServedHash = [Convert]::ToHexString($selectorSha.ComputeHash($selectorServedBytes)).ToLowerInvariant()
  } finally { $selectorSha.Dispose() }
  return [ordered]@{
    recordedAt = [DateTimeOffset]::Now.ToString('o')
    head = (& git rev-parse HEAD).Trim()
    branch = (& git branch --show-current).Trim()
    scope = 'Verified integrated-build inputs, selector spec, base/isolated Playwright configuration, runner and HTML/CLI. Preview bytes fetched from port 4367. Not an exhaustive dependency inventory.'
    files = @($selectorFiles)
    preview = [ordered]@{ url = 'http://127.0.0.1:4367/'; bytes = $selectorServedBytes.Length; sha256 = $selectorServedHash }
  }
}

$selectorBefore = Get-SelectorRunSnapshot
$selectorBefore | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $selectorEvidence "browser-source-before-$selectorRunId.json") -Encoding utf8
if ($selectorBefore.preview.sha256 -ne $selectorPreviewIdentity.servedHtmlSha256) {
  throw 'The reused preview no longer matches the verified production preview identity.'
}
foreach ($selectorExpectedInput in $selectorVerifiedInputs.inputs) {
  $selectorActualInput = $selectorBefore.files | Where-Object { $_.path -eq $selectorExpectedInput.path }
  if ($selectorActualInput.sha256 -ne $selectorExpectedInput.sha256) {
    throw "A verified build input drifted: $($selectorExpectedInput.path)"
  }
}
$env:THREADPACK_TEST_PORT = '4367'
$env:THREADPACK_BROWSER = 'chromium'
$env:PLAYWRIGHT_JSON_OUTPUT_FILE = Join-Path $selectorEvidence "browser-results-$selectorRunId.json"
$env:CI = ''
$selectorStarted = [DateTimeOffset]::Now
$selectorTimer = [System.Diagnostics.Stopwatch]::StartNew()
$selectorHadNoCopyPrompt = Test-Path -LiteralPath 'Env:\PLAYWRIGHT_NO_COPY_PROMPT'
$selectorPreviousNoCopyPrompt = $env:PLAYWRIGHT_NO_COPY_PROMPT
try {
  # Installed Playwright omits automatic failure page snapshots when this is set.
  # Its default error-context aria snapshot includes sensitive input values.
  $env:PLAYWRIGHT_NO_COPY_PROMPT = '1'
  & 'E:\node\npx.ps1' playwright test memory-ai-session-selector.spec.ts --config (Join-Path $selectorEvidence 'browser-playwright-run-2.config.ts') --project=chromium --workers=1 --retries=0 --reporter=list,json --output $selectorOutput 1> (Join-Path $selectorEvidence "browser-$selectorRunId.stdout.txt") 2> (Join-Path $selectorEvidence "browser-$selectorRunId.stderr.txt")
  $selectorExitCode = $LASTEXITCODE
} finally {
  if ($selectorHadNoCopyPrompt) {
    $env:PLAYWRIGHT_NO_COPY_PROMPT = $selectorPreviousNoCopyPrompt
  } else {
    Remove-Item -LiteralPath 'Env:\PLAYWRIGHT_NO_COPY_PROMPT' -ErrorAction SilentlyContinue
  }
}
$selectorTimer.Stop()
$selectorAfter = Get-SelectorRunSnapshot
$selectorAfter | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $selectorEvidence "browser-source-after-$selectorRunId.json") -Encoding utf8
$selectorComparisons = foreach ($selectorExpectedFile in $selectorBefore.files) {
  $selectorActualFile = $selectorAfter.files | Where-Object { $_.path -eq $selectorExpectedFile.path }
  [ordered]@{
    path = $selectorExpectedFile.path
    unchanged = ($selectorExpectedFile.sha256 -eq $selectorActualFile.sha256 -and $selectorExpectedFile.bytes -eq $selectorActualFile.bytes)
    beforeSha256 = $selectorExpectedFile.sha256
    afterSha256 = $selectorActualFile.sha256
  }
}
$selectorExecution = [ordered]@{
  startedAt = $selectorStarted.ToString('o')
  finishedAt = [DateTimeOffset]::Now.ToString('o')
  durationSeconds = $selectorTimer.Elapsed.TotalSeconds
  exitCode = $selectorExitCode
  command = 'npx playwright test memory-ai-session-selector.spec.ts --config docs/release/evidence/ultimate-stage8/ai-session-selector-20261207/browser-playwright-run-2.config.ts --project=chromium --workers=1 --retries=0 --reporter=list,json --output docs/release/evidence/ultimate-stage8/ai-session-selector-20261207/browser-output-run-2'
  browser = 'chromium'
  workers = 1
  retries = 0
  port = 4367
  webServerDisabled = $true
  buildInvoked = $false
  provider = 'Explicit Playwright route stub at a reserved .invalid endpoint; no real provider call.'
  secretHandling = 'Synthetic credential generated inside the browser; no Authorization values, headers or raw provider payloads are persisted; trace is off and automatic failure page snapshots are omitted for the Playwright subprocess.'
  automaticFailurePageSnapshotDisabled = $true
  failureSnapshotControl = 'PLAYWRIGHT_NO_COPY_PROMPT=1 during the subprocess, with the previous value or absence restored in finally.'
  failureSnapshotControlRestored = ((Test-Path -LiteralPath 'Env:\PLAYWRIGHT_NO_COPY_PROMPT') -eq $selectorHadNoCopyPrompt -and $env:PLAYWRIGHT_NO_COPY_PROMPT -ceq $selectorPreviousNoCopyPrompt)
  headUnchanged = ($selectorBefore.head -eq $selectorAfter.head)
  verifiedBuildInputCount = @($selectorVerifiedInputs.inputs).Count
  recordedFileCount = @($selectorBefore.files).Count
  allRecordedFilesUnchanged = (@($selectorComparisons | Where-Object { -not $_.unchanged }).Count -eq 0)
  servedPreviewUnchanged = ($selectorBefore.preview.sha256 -eq $selectorAfter.preview.sha256 -and $selectorBefore.preview.bytes -eq $selectorAfter.preview.bytes)
  hashComparison = @($selectorComparisons)
}
$selectorExecution | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $selectorExecutionPath -Encoding utf8
[pscustomobject]$selectorExecution | Select-Object startedAt, finishedAt, durationSeconds, exitCode, allRecordedFilesUnchanged, servedPreviewUnchanged | ConvertTo-Json
Get-Content -LiteralPath (Join-Path $selectorEvidence "browser-$selectorRunId.stdout.txt") -Tail 80
Get-Content -LiteralPath (Join-Path $selectorEvidence "browser-$selectorRunId.stderr.txt") -Tail 40
exit $selectorExitCode
