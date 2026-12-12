@echo off
setlocal

set "ROOT=%~dp0"
if not exist "%ROOT%runtime\node.exe" goto missing_runtime

"%ROOT%runtime\node.exe" "%ROOT%serve-candidate.mjs" --open
if errorlevel 1 pause
exit /b %errorlevel%

:missing_runtime
echo This candidate does not include a verified Windows Node.js runtime.
pause
exit /b 1
