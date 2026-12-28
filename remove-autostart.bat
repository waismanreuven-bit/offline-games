@echo off
del "%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\offline-games.vbs"
taskkill /f /im node.exe >nul 2>nul
echo Autostart removed.
pause
