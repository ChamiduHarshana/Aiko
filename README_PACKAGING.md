# Aiko AI Assistant — Mystic HUD Packaging Guide

## 1. Local Run

```bash
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
python app.py
```

Aiko starts FastAPI/Uvicorn on `http://127.0.0.1:8765` (or the next free port) and opens your default browser automatically.

## 2. Build Standalone `Aiko.exe` with PyInstaller

Run this exact command on Windows from the project root:

```bash
pyinstaller --noconfirm --clean --onefile --noconsole --name Aiko --add-data "static;static" --collect-all google.genai --collect-all PIL app.py
```

- Output executable: `dist/Aiko.exe`.
- User API keys and scratchpad notes are saved to `%APPDATA%\Aiko\aiko_config.json` and `%APPDATA%\Aiko\aiko_notes.txt`, so end users can replace their Google AI Studio key at runtime without rebuilding or restarting.
