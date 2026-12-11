@echo off
title QC Simulator
cd /d "%~dp0"
echo Checking what the QC Simulator needs (Node.js, libraries, browser engines)...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0Setup.ps1"
if errorlevel 1 (
  echo.
  echo Setup did not finish. Read the message above, fix it, then run this file again.
  pause
  exit /b 1
)
if exist "%~dp0tools\ms-playwright" set "PLAYWRIGHT_BROWSERS_PATH=%~dp0tools\ms-playwright"
set "NODE_EXE=node"
if exist "%~dp0tools\node\node.exe" set "NODE_EXE=%~dp0tools\node\node.exe"
"%NODE_EXE%" server.js
pause
