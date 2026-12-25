@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Запуск ResearchWorld Demo City (http://localhost:8124/game/web/)...
start "" "http://localhost:8124/game/web/"
python -m http.server 8124
