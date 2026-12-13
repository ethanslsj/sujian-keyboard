@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is required. Install https://nodejs.org
  pause
  exit /b 1
)
if not exist dist\index.html (
  echo Build first with npm ci and npm run build.
  pause
  exit /b 1
)
node scripts/serve.mjs --open
pause
