@echo off
cd /d "%~dp0"
echo Starting City 3D Assets Viewer on http://localhost:8123/
start "" http://localhost:8123/
python -m http.server 8123
pause
