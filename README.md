# Aiko AI Assistant · Ocean Twilight & Universal Orb

Aiko is a lightweight, standalone desktop AI assistant powered by Python (**FastAPI** + **Uvicorn** + **Google GenAI SDK**) with a single-screen, viewport-locked web UI featuring an animated Japanese sunset-to-moonrise ocean horizon, falling sakura petals, snow, golden-cyan fireflies, an expanding/contracting cosmic **Universal Orb**, browser voice input/output, and safety-guarded Windows desktop controls.

Every end user runs their own portable `Aiko.exe` and enters or replaces their personal **Google AI Studio API key** directly inside **API Key Settings**—no hardcoded secrets or code edits required.

---

## Project Structure

```text
.
├── app.py                        # FastAPI + Uvicorn backend, Gemini function calling & PyInstaller pathing
├── requirements.txt              # Python dependencies (FastAPI, Uvicorn, google-genai, psutil, PyInstaller)
├── .gitignore                    # Excludes venvs, build/dist artifacts, local configs & screenshots
├── .github/workflows/
│   └── build-exe.yml             # Automated Windows Aiko.exe build via GitHub Actions
└── static/
    └── index.html                # Lightweight single-screen Ocean Twilight & Universal Orb UI
```

---

## Key Features

- **Single-Screen Pure Glass Workspace (`100dvh`)**: Zero outer page scrolling on desktop; internal message stream and panels scroll cleanly inside fixed bounds, with responsive stacking down to 360px.
- **Lively Ocean Sunset-to-Moonrise Horizon**: Smoothly cycles between sakura-amber sunset and silver-cyan moonrise (`Auto Cycle`, `Sunset`, or `Moonrise`), complete with multi-depth coastal hills, a Japanese torii silhouette, shoreline lantern glows, drifting boat light, and falling sakura, snow, and firefly particles.
- **Reactive Universal Cosmic Orb**: Expands and contracts organically while Aiko speaks, pulses while listening, rotates calmly while thinking, and activates voice/input on click.
- **Replaceable API Key at Runtime**: Save, replace, or remove your Google AI Studio API key inside **API Key Settings** without restarting.
- **Safe Desktop Control Tools (Gemini Function Calling)**:
  - Launch allowlisted apps (`browser`, `vscode`, `terminal`, `explorer`, `taskmgr`, `calculator`, `notepad`).
  - Open URLs, focus windows, read CPU/RAM/disk/battery telemetry, and safely manage non-system processes.
  - Adjust volume, capture screenshots, lock screen, manage clipboard, organize Downloads, and save quick notes.

---

## Getting & Replacing Your Google AI Studio API Key

1. Visit [Google AI Studio](https://aistudio.google.com/apikey) and sign in with your Google account.
2. Click **Create API key** and copy your key (`AIza...`).
3. Launch Aiko (`Aiko.exe` or `python app.py`)—your browser opens automatically to `http://127.0.0.1:8000`.
4. Click **API Key Settings**, paste your key, and click **Save Key**.
5. Reopen **API Key Settings** anytime to replace or clear your key immediately without restarting.

---

## Run Locally (Development)

```bash
python -m venv .venv
# Windows:
.venv\Scripts\activate
# macOS / Linux:
# source .venv/bin/activate

pip install -r requirements.txt
python app.py
```

Aiko binds to `http://127.0.0.1:8000` (or the next free local port) and launches your default browser automatically.

---

## Build Standalone `Aiko.exe` Locally (PyInstaller)

Run on Windows from the repository root:

```bash
pyinstaller --noconfirm --clean --onefile --noconsole --name Aiko --add-data "static;static" --collect-all google.genai --collect-all PIL app.py
```

The standalone executable will be created at `dist/Aiko.exe`:
- `static/` assets are bundled inside the `.exe` and resolved via `sys._MEIPASS`.
- `aiko_config.json` and `aiko_notes.txt` are stored next to `Aiko.exe` when writable (or `%APPDATA%\Aiko\` if launched from a read-only directory).

---

## Security Notes

- **Never commit API keys**: `.gitignore` excludes `aiko_config.json`, `.env*`, screenshots, and local notes.
- **Server-side only**: Your API key is never exposed in full to the browser; `/api/status` returns only a masked preview (`AIza...1234`).
- **Safe desktop boundaries**: File operations stay within user folders (`Desktop`, `Documents`, `Downloads`, `Pictures`), critical OS processes cannot be terminated, and power actions require explicit confirmation.
