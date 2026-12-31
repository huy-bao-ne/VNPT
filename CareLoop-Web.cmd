@echo off
setlocal
cd /d "%~dp0"
set "PORT=3215"
set "BIND_HOST=127.0.0.1"
set "CARELOOP_DB=data/webtrial-3215.sqlite"
set "CARELOOP_PREWARM_TTS=0"
set "DATABASE_URL="
set "REDIS_URL="
set "VNPT_HIS_URL="
set "VNPT_VNCALLBOT_URL="
node -e "fetch('http://127.0.0.1:3215/api/session').then(x=>x.json()).then(x=>process.exit(typeof x.secure==='boolean' ? 0:1)).catch(()=>process.exit(1))" 2>nul
if not errorlevel 1 (
  start "" http://127.0.0.1:3215/patient
  exit /b 0
)
echo CareLoop Web - Open http://127.0.0.1:3215/patient
echo Keep this window open. Ctrl+C to stop.
node -e "for(const k of ['DATABASE_URL','REDIS_URL','VNPT_HIS_URL','VNPT_VNCALLBOT_URL'])process.env[k]='';import('./server.js')"
if errorlevel 1 pause
