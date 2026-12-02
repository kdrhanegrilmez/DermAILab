@echo off
setlocal
cd /d "%~dp0"

if not exist ".venv\Scripts\python.exe" (
    echo [DermAI Lab] Izole sanal ortam (.venv) olusturuluyor...
    python -m venv .venv
    ".venv\Scripts\python.exe" -m pip install --upgrade pip
    ".venv\Scripts\pip.exe" install -r requirements.txt
)

echo [DermAI Lab] Sunucu baslatiliyor: http://127.0.0.1:8000
echo (Yerel GPU kullanilmaz — CNN/ViT egitiminiz etkilenmez.)
".venv\Scripts\python.exe" -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload
pause
