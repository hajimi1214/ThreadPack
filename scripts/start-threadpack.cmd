@echo off
setlocal

where node >nul 2>nul
if errorlevel 1 goto missing_node

node -e "const [major, minor] = process.versions.node.split('.').map(Number); process.exit(major > 20 || (major === 20 && minor >= 19) ? 0 : 1)"
if errorlevel 1 goto missing_node

node "%~dp0serve-candidate.mjs" --open
if errorlevel 1 pause
exit /b %errorlevel%

:missing_node
echo ThreadPack requires Node.js 20.19 or later. Install Node.js, add it to PATH, and try again.
pause
exit /b 1
