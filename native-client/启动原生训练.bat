@echo off
cd /d "%~dp0.."
node tools\native-dev.mjs
if errorlevel 1 pause
