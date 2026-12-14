@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Starting Agency Control Center GUI (Persian)...
py -3 gui_app.py
if errorlevel 1 python gui_app.py
if errorlevel 1 (
  echo Python/tkinter failed.
  pause
)
