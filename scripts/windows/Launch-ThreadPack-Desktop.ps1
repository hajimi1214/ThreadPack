param([switch]$Check)

$ErrorActionPreference = 'Stop'
try {
  $manifestPath = Join-Path $PSScriptRoot 'PORTABLE-MANIFEST.json'
  $manifest = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
  $webEntry = [string]$manifest.webEntry
  if ($manifest.format -ne 'threadpack_windows_portable' -or $webEntry -notmatch '^ThreadPack-[A-Za-z0-9][A-Za-z0-9.+-]{0,80}\.html$') {
    throw 'The portable manifest has no supported Web entry.'
  }
  $htmlPath = Join-Path $PSScriptRoot $webEntry
  if (-not (Test-Path -LiteralPath $htmlPath -PathType Leaf)) { throw 'The portable Web entry is missing.' }
  $appUrl = [Uri]::new([System.IO.Path]::GetFullPath($htmlPath)).AbsoluteUri
  $browserPath = $null
  $browserCandidates = @()
  foreach ($basePath in @($env:LOCALAPPDATA, $env:ProgramFiles, [Environment]::GetEnvironmentVariable('ProgramFiles(x86)'))) {
    if (-not $basePath) { continue }
    $browserCandidates += Join-Path $basePath 'Microsoft\Edge\Application\msedge.exe'
    $browserCandidates += Join-Path $basePath 'Google\Chrome\Application\chrome.exe'
  }
  foreach ($candidate in $browserCandidates) {
    if (Test-Path -LiteralPath $candidate -PathType Leaf) { $browserPath = $candidate; break }
  }
  if (-not $browserPath) {
    foreach ($name in @('msedge.exe', 'chrome.exe', 'google-chrome.exe')) {
      $command = Get-Command -Name $name -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
      if ($command) { $browserPath = $command.Source; break }
    }
  }
  $mode = if ($browserPath) { 'app' } else { 'default-browser' }
  if ($Check) {
    @{ mode = $mode; webEntry = $webEntry; browserDetected = [bool]$browserPath } | ConvertTo-Json -Compress
    exit 0
  }
  $processInfo = [System.Diagnostics.ProcessStartInfo]::new()
  $processInfo.WorkingDirectory = $PSScriptRoot
  $processInfo.WindowStyle = [System.Diagnostics.ProcessWindowStyle]::Normal
  if ($browserPath) {
    $processInfo.FileName = $browserPath
    $processInfo.Arguments = '--app="' + $appUrl + '"'
    $processInfo.UseShellExecute = $false
  } else {
    $processInfo.FileName = $htmlPath
    $processInfo.UseShellExecute = $true
  }
  $process = [System.Diagnostics.Process]::Start($processInfo)
  if (-not $process) { throw 'The application window could not be opened.' }
  $process.Dispose()
} catch {
  [Console]::Error.WriteLine('ThreadPack could not open its offline application. Check the package manifest, HTML entry and installed browser.')
  exit 1
}
