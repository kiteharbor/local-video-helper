@echo off
rem Runs the video tool: video.cmd <command> [options], for example: video.cmd status
rem It needs a Node.js with the fix for CVE-2026-111497 (22.23.4, 24.22.1, 26.12.1 or newer). Without
rem one, it first downloads a portable Node.js into .local\node (no admin rights, nothing installed
rem outside this folder). A portable Node.js without the fix is downloaded again.
setlocal
set "ROOT=%~dp0"
set "OK=%ROOT%tools\bootstrap\node-ok.cjs"
set "NODE=%ROOT%.local\node\node.exe"
if exist "%NODE%" "%NODE%" "%OK%" >nul 2>&1 && goto run
set "NODE="
node "%OK%" >nul 2>&1 && set "NODE=node"
if defined NODE goto run
echo No Node.js with the fix for CVE-2026-111497 (22.23.4, 24.22.1, 26.12.1 or newer). Getting a portable Node.js into .local\node ...
powershell -NoProfile -ExecutionPolicy Bypass -File "%ROOT%tools\bootstrap\node.ps1"
if errorlevel 1 exit /b 1
set "NODE=%ROOT%.local\node\node.exe"
:run
"%NODE%" "%ROOT%tools\video.ts" %* & goto :end
:end
rem The line above jumps here by name, so it does not matter where this file ends: an update
rem can replace this file while it runs. Keep the node line, with its jump, as it is.
exit /b %errorlevel%
