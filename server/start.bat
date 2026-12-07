@echo off
chcp 65001 >nul
title Ore Rush - serwer
cd /d "%~dp0"
where node >nul 2>nul
if %errorlevel%==0 goto run
if exist "%~dp0node\node.exe" (
  set "PATH=%~dp0node;%PATH%"
  goto run
)
echo Pobieram Node.js (jednorazowo, ok. 30 MB)...
powershell -NoProfile -Command "$ProgressPreference='SilentlyContinue'; Invoke-WebRequest https://nodejs.org/dist/v20.18.0/node-v20.18.0-win-x64.zip -OutFile node.zip; Expand-Archive node.zip -DestinationPath nodetmp -Force; Move-Item nodetmp\node-v20.18.0-win-x64 node -Force; Remove-Item node.zip, nodetmp -Recurse -Force"
set "PATH=%~dp0node;%PATH%"
:run
if not exist node_modules\nodemailer (
  echo Instaluje biblioteki...
  call npm install --omit=dev
)
echo.
echo === Serwer Ore Rush dziala. W grze: Multiplayer, adres ws://localhost:8080 ===
echo === Znajomi: ws://TWOJ_IP:8080 (przekieruj port 8080 na routerze) ===
echo === Wpisz  stop  i Enter, aby zapisac swiat i wylaczyc serwer. Komenda  list  pokazuje graczy. ===
echo.
node index.js
pause
