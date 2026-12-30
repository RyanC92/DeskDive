@echo off
rem DeskDive UI: launch the hidden tray host (starts server, opens browser).
start "" powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%~dp0deskdive-ui-tray.ps1"
exit /b 0