@echo off
rem DeskDive UI launcher (PATH entry). Starts the hidden tray host;
rem the server itself runs detached with no console window.
start "" powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%~dp0deskdive-ui-tray.ps1"
exit /b 0
