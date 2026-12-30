@echo off
setlocal
cd /d "%~dp0"
node -e "fetch('http://127.0.0.1:3210/api/session').then(x=>x.json()).then(x=>process.exit(x.secure ? 0:1)).catch(()=>process.exit(1))" 2>nul
if not errorlevel 1 (
  start "" http://127.0.0.1:3210
  exit /b 0
)
echo CareLoop v0.4 - http://127.0.0.1:3210 - Ctrl+C to stop
node deploy/local.js
if errorlevel 1 pause
