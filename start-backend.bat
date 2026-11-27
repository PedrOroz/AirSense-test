@echo off
cd /d "%~dp0backend"
echo Iniciando AirSense Backend en http://127.0.0.1:8001...
echo Puerto Arduino: COM12 (115200 baud)
".venv\Scripts\python.exe" -m uvicorn app.main:app --port 8001 --reload
pause
