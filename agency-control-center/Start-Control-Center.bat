@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Agency Control Center FINAL 3.0
py -3 control_center.py
if errorlevel 1 python control_center.py
pause
