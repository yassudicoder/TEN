@echo off
cd /d "%~dp0"
.venv\Scripts\python.exe -m uvicorn ten_audio.main:app --host 127.0.0.1 --port 8768
