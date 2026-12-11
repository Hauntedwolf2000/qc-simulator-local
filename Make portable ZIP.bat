@echo off
title QC Simulator - make a portable ZIP
cd /d "%~dp0"
echo This makes dist\QC-Simulator-v...-portable.zip: the tool, its libraries, Node.js and the browser engines,
echo so it runs on another Windows 10 or 11 PC without the internet.
echo (For a small ZIP that downloads what it needs on first run, use:  node scripts\pack.js --lite )
echo.
set "NODE_EXE=node"
if exist "%~dp0tools\node\node.exe" set "NODE_EXE=%~dp0tools\node\node.exe"
"%NODE_EXE%" scripts\pack.js %*
pause
