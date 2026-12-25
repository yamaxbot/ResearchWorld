@echo off
chcp 65001 >nul
cd /d "%~dp0"
set PYTHONPATH=%~dp0signal-search
set PYTHONUTF8=1
python -m researchworld.cli update
pause
