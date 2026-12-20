@echo off
REM Double-click this to install. It runs install.ps1 without needing to change
REM the PowerShell execution policy on this PC.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1" %*
set "RC=%errorlevel%"
echo.
pause
exit /b %RC%
