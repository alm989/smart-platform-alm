@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Agency Control Center FINAL 3.0
echo [1] GUI window (recommended)
echo [2] CLI menu
set /p c=Select 1 or 2: 
if "%c%"=="2" goto cli
py -3 gui_app.py
if errorlevel 1 python gui_app.py
goto end
:cli
py -3 control_center.py
if errorlevel 1 python control_center.py
:end
pause
