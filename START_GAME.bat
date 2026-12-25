@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Запуск ResearchWorld (http://localhost:8124/game/web/)...
set PYTHONPATH=%~dp0signal-search
set PYTHONUTF8=1
start "" "http://localhost:8124/game/web/"
python -m researchworld.cli serve --daily
