@echo off
setlocal
cd /d "%TEMP%"
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0Uninstall-ThreadPack.ps1" -KeepUninstallLauncher %*
exit /b %ERRORLEVEL%
