@echo off
rem Double-click this to open SOC Path. It starts a tiny local web server and opens the app in your browser.
cd /d "%~dp0"
start "SOC Path server" /min powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\serve.ps1" -Root "%~dp0." -Port 8767
timeout /t 2 /nobreak >nul
start "" "http://localhost:8767/"
