@echo off
title Fletch: prepare applications
cd /d "%~dp0"

curl -s -o nul --max-time 5 http://127.0.0.1:4173/api/health
if errorlevel 1 (
  echo Fletch isn't running. Start run.bat first, then run this again.
  pause
  exit /b 1
)
where claude >nul 2>&1
if errorlevel 1 (
  echo Claude Code isn't installed. Open this folder in Antigravity or any other
  echo coding agent instead and type: prepare my applications
  pause
  exit /b 1
)

:: It may run only the apply command and edit only the queue folder. Anything else asks you first.
claude "prepare my applications" --allowedTools "Bash(node engine/apply.mjs *)" "PowerShell(node engine/apply.mjs *)" "Read(/engine/data/queue/**)" "Edit(/engine/data/queue/**)"
pause
