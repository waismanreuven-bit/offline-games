@echo off
rem Starts Offline Games hidden at every login. Run once.
where node >nul 2>nul || (echo Node.js is not installed. Get it from https://nodejs.org then run this again. & pause & exit /b 1)
set "APP=%~dp0"
set "STARTUP=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup"
> "%STARTUP%\offline-games.vbs" echo CreateObject("WScript.Shell").Run "cmd /c cd /d ""%APP%"" && node server.js", 0, False
wscript "%STARTUP%\offline-games.vbs"
echo Done. Offline Games now starts automatically at login.
echo Open http://localhost:3000
pause
