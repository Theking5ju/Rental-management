@echo off
title Rental Property Manager
cd /d "%~dp0"
echo Starting Rental Property Manager...
echo Opening http://localhost:3000 in your browser...
start "" "http://localhost:3000"
"C:\Program Files\nodejs\node.exe" server.js
pause
