@echo off
setlocal
set "ELECTRON_RUN_AS_NODE=1"
"%~dp0MonsterForge.exe" "%~dp0resources\app\agent\cli.cjs" %*
exit /b %errorlevel%
