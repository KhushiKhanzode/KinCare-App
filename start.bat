@echo off
title KinCare server
node -v >nul 2>&1 || (echo Node.js is not installed. Get the LTS version from https://nodejs.org & pause & exit /b)
echo Starting KinCare. Keep this window open.
start "" http://localhost:3000
node --no-warnings server.js
pause
