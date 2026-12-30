@echo off
setlocal
cd /d "%~dp0"
set "PORT=3210"
node -e "fetch('http://127.0.0.1:3210/api/session').then(x=>x.json()).then(x=>process.exit(typeof x.secure==='boolean' ? 0:1)).catch(()=>process.exit(1))" 2>nul
if not errorlevel 1 (
  start "" http://127.0.0.1:3210
  exit /b 0
)
echo CareLoop - Demo. Requires Node.js 24 or newer.
echo Open http://127.0.0.1:3210 and keep this window open. Ctrl+C to stop.
node server.js
if errorlevel 1 pause
