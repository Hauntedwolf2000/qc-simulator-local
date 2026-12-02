@echo off
title QC Simulator
cd /d "%~dp0"
if not exist node_modules\playwright-core (
  echo Installing the tool's libraries, one time only...
  call npm install --no-audit --no-fund
)
node server.js
pause
