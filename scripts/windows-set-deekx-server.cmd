@echo off
REM Deekx Windows: sunucuyu id.exfinpdks.com yap (cift tikla)
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0windows-set-deekx-server.ps1"
if errorlevel 1 pause
echo.
pause
