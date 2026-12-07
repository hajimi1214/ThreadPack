$ErrorActionPreference = 'Stop'
$workspace = (Get-Location).Path
$evidence = Join-Path $workspace 'docs/release/evidence/ultimate-stage8/session-pagination-20261207'
$runId = 'run-1'
$outputDir = Join-Path $evidence "browser-output-$runId"
if (Test-Path -LiteralPath $outputDir) { throw "Evidence output already exists: $outputDir" }
$inputs = Get-Content -LiteralPath (Join-Path $evidence 'build-source-after-run-1.json') -Raw | ConvertFrom-Json
$relativePaths = @($inputs.inputs.path) + @('playwright.config.ts', 'docs/release/evidence/ultimate-stage8/session-pagination-20261207/browser-playwright-run-1.config.ts', 'docs/release/evidence/ultimate-stage8/session-pagination-20261207/browser-execute-run-1.ps1', 'dist/index.html', 'dist-cli/threadpack.mjs')
function Get-RunSnapshot {
  $files = foreach ($relative in $relativePaths) {
    $full = Join-Path $workspace $relative
    $file = Get-Item -LiteralPath $full
    [ordered]@{ path = $relative; bytes = $file.Length; sha256 = (Get-FileHash -LiteralPath $full -Algorithm SHA256).Hash.ToLowerInvariant() }
  }
  $http = [System.Net.Http.HttpClient]::new()
  try { $bytes = $http.GetByteArrayAsync('http://127.0.0.1:4367/').GetAwaiter().GetResult() } finally { $http.Dispose() }
  $sha = [System.Security.Cryptography.SHA256]::Create()
  try { $servedHash = [Convert]::ToHexString($sha.ComputeHash($bytes)).ToLowerInvariant() } finally { $sha.Dispose() }
  [ordered]@{
    recordedAt = [DateTimeOffset]::Now.ToString('o')
    head = (& git rev-parse HEAD).Trim()
    branch = (& git branch --show-current).Trim()
    scope = '15 build inputs plus Playwright base/isolated-run configuration and built HTML/CLI. HTTP bytes fetched from reused preview. Not an exhaustive dependency inventory.'
    files = @($files)
    preview = [ordered]@{ url = 'http://127.0.0.1:4367/'; bytes = $bytes.Length; sha256 = $servedHash }
  }
}
$before = Get-RunSnapshot
$before | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $evidence "browser-source-before-$runId.json") -Encoding utf8
if ($before.preview.sha256 -ne 'f980b1f7be49f9a316389b880d970707c664e43ee2e38f9c06852a463f3c6c98') { throw 'Preview hash drifted before browser run' }
foreach ($expectedInput in $inputs.inputs) {
  $actual = $before.files | Where-Object { $_.path -eq $expectedInput.path }
  if ($actual.sha256 -ne $expectedInput.sha256) { throw "Build input drifted: $($expectedInput.path)" }
}
$env:THREADPACK_TEST_PORT = '4367'
$env:THREADPACK_BROWSER = 'chromium'
$env:PLAYWRIGHT_JSON_OUTPUT_FILE = Join-Path $evidence "browser-results-$runId.json"
$env:CI = ''
$started = [DateTimeOffset]::Now
$timer = [System.Diagnostics.Stopwatch]::StartNew()
& 'E:\node\npx.ps1' playwright test project-session-pagination.spec.ts --config (Join-Path $evidence 'browser-playwright-run-1.config.ts') --project=chromium --workers=1 --retries=0 --reporter=list,json --output $outputDir 1> (Join-Path $evidence "browser-$runId.stdout.txt") 2> (Join-Path $evidence "browser-$runId.stderr.txt")
$exitCode = $LASTEXITCODE
$timer.Stop()
$after = Get-RunSnapshot
$after | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $evidence "browser-source-after-$runId.json") -Encoding utf8
$hashComparison = foreach ($file in $before.files) {
  $match = $after.files | Where-Object { $_.path -eq $file.path }
  [ordered]@{ path = $file.path; unchanged = ($file.sha256 -eq $match.sha256 -and $file.bytes -eq $match.bytes); beforeSha256 = $file.sha256; afterSha256 = $match.sha256 }
}
$execution = [ordered]@{
  startedAt = $started.ToString('o')
  finishedAt = [DateTimeOffset]::Now.ToString('o')
  durationSeconds = $timer.Elapsed.TotalSeconds
  exitCode = $exitCode
  command = 'npx playwright test project-session-pagination.spec.ts --config docs/release/evidence/ultimate-stage8/session-pagination-20261207/browser-playwright-run-1.config.ts --project=chromium --workers=1 --retries=0 --reporter=list,json --output docs/release/evidence/ultimate-stage8/session-pagination-20261207/browser-output-run-1'
  browser = 'chromium'
  workers = 1
  retries = 0
  port = 4367
  webServerDisabled = $true
  buildInvoked = $false
  headUnchanged = ($before.head -eq $after.head)
  allRecordedFilesUnchanged = (@($hashComparison | Where-Object { -not $_.unchanged }).Count -eq 0)
  servedPreviewUnchanged = ($before.preview.sha256 -eq $after.preview.sha256 -and $before.preview.bytes -eq $after.preview.bytes)
  hashComparison = @($hashComparison)
}
$execution | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $evidence "browser-execution-$runId.json") -Encoding utf8
$execution | Select-Object startedAt,finishedAt,durationSeconds,exitCode,allRecordedFilesUnchanged,servedPreviewUnchanged | ConvertTo-Json
Get-Content -LiteralPath (Join-Path $evidence "browser-$runId.stdout.txt") -Tail 80
Get-Content -LiteralPath (Join-Path $evidence "browser-$runId.stderr.txt") -Tail 40
exit $exitCode

