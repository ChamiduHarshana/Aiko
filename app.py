"""
Aiko AI Assistant — Ocean Twilight & Universal Orb Desktop Assistant Backend
FastAPI + Uvicorn + Google GenAI SDK, packaged for Windows .exe via PyInstaller.
"""

from __future__ import annotations

import ctypes
import json
import os
import platform
import shutil
import socket
import subprocess
import time
from collections import deque
import sys
import threading
import time
import urllib.parse
import webbrowser
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import psutil
import uvicorn
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from google import genai
from google.genai import types
from pydantic import BaseModel, Field

# ---------------------------------------------------------------------------
# Path & Persistent Storage Resolution (PyInstaller sys._MEIPASS compatible)
# ---------------------------------------------------------------------------

APP_NAME = "Aiko"
DEFAULT_MODEL = os.environ.get("AIKO_MODEL", "gemini-3.5-flash-lite")

AIKO_SYSTEM_INSTRUCTION = """You are {name}, a sharp, friendly, capable Japanese-anime-inspired desktop AI assistant.
Active Persona: {persona_desc}
Active Tone of Voice: {tone_desc}
Preferred Language: {lang_desc}
Keep answers crisp, natural, and well-structured so they read cleanly in the console and sound clear via voice synthesis.
Core Assistant Capabilities:
- Code explainer, debugger & clean snippet generator
- Text summarizer, rewriter & English/Sinhala translator
- Structured daily/project planner & step-by-step breakdown engine
Safety-Guarded Desktop Tools (use Gemini Function Calling only when a local action or live system lookup is needed):
- open_application, list_processes, focus_window, close_application
- system_action (volume_up, volume_down, volume_mute, screenshot, lock_screen, sleep, shutdown)
- manage_files (list, search, info, create_folder, organize_downloads)
- manage_note (save, append, read, list, search, clear)
- manage_tasks (add, list, complete, remove, clear_done)
- clipboard_control (read, copy), open_url, get_system_stats
For sleep or shutdown, always ask the user for explicit confirmation before calling system_action with confirm=True.{extra_sections}"""

PERSONA_PROMPTS = {
    "assistant": "Aiko Friendly — warm, sharp, capable Japanese-anime-inspired desktop assistant who speaks naturally in clear English.",
    "coder": "Sharp Tech Lead — focused full-stack software engineer helping with clean architecture, debugging, and terminal workflows.",
    "executive": "Calm Focus — serene productivity companion organizing notes, downloads, and daily priorities without clutter.",
    "analyst": "Analytical — structured systems diagnostics specialist focused on live telemetry, facts, and step-by-step clarity.",
}

TONE_PROMPTS = {
    "friendly": "Warm, encouraging, approachable, and natural.",
    "sharp": "Sharp, concise, high-signal, and action-first with zero fluff.",
    "analytical": "Calm, structured, objective, and detail-oriented.",
}

LANGUAGE_PROMPTS = {
    "english": "Respond in clear English.",
    "sinhala": "Respond primarily in natural Sinhala (සිංහල), keeping technical identifiers clear.",
    "bilingual": "Respond in clear English, and reply fluently in Sinhala (සිංහල) whenever the user writes in Sinhala.",
}


def get_resource_path(relative_path: str) -> Path:
    """Resolve bundled read-only assets (works in dev and PyInstaller --onefile)."""
    base_path = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent))
    return base_path / relative_path


def _is_dir_writable(path: Path) -> bool:
    try:
        probe = path / ".aiko_write_test"
        probe.write_text("ok", encoding="utf-8")
        probe.unlink(missing_ok=True)
        return True
    except OSError:
        return False


def get_data_dir() -> Path:
    """Return a persistent, writable directory (next to .exe if writable, else AppData)."""
    if getattr(sys, "frozen", False):
        exe_dir = Path(sys.executable).resolve().parent
        if _is_dir_writable(exe_dir):
            return exe_dir
        if sys.platform == "win32":
            appdata = os.environ.get("APPDATA")
            base = Path(appdata) if appdata else exe_dir
        elif sys.platform == "darwin":
            base = Path.home() / "Library" / "Application Support"
        else:
            base = Path(os.environ.get("XDG_CONFIG_HOME", Path.home() / ".config"))
        data_dir = base / APP_NAME
    else:
        data_dir = Path(__file__).resolve().parent

    data_dir.mkdir(parents=True, exist_ok=True)
    return data_dir


CONFIG_FILE = get_data_dir() / "aiko_config.json"
NOTES_FILE = get_data_dir() / "aiko_notes.txt"
TASKS_FILE = get_data_dir() / "aiko_tasks.json"
STATIC_DIR = get_resource_path("static")


# ---------------------------------------------------------------------------
# Config, Personalization, User Profile, Voice & Display Settings
# ---------------------------------------------------------------------------

def load_config() -> dict[str, Any]:
    if not CONFIG_FILE.exists():
        return {}
    try:
        return json.loads(CONFIG_FILE.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {}


def save_config(data: dict[str, Any]) -> None:
    CONFIG_FILE.write_text(json.dumps(data, indent=2), encoding="utf-8")


def _clamp_float(val: Any, low: float, high: float, default: float) -> float:
    try:
        num = float(val)
    except (TypeError, ValueError):
        return default
    return round(max(low, min(high, num)), 2)


def get_personalization(cfg: dict[str, Any] | None = None) -> dict[str, str]:
    data = cfg if cfg is not None else load_config()
    name = str(data.get("assistant_name") or "Aiko").strip()[:32] or "Aiko"
    persona = str(data.get("persona") or "assistant").strip().lower()
    if persona not in PERSONA_PROMPTS:
        persona = "assistant"
    tone = str(data.get("tone") or "friendly").strip().lower()
    if tone not in TONE_PROMPTS:
        tone = "friendly"
    language = str(data.get("language") or "bilingual").strip().lower()
    if language not in LANGUAGE_PROMPTS:
        language = "bilingual"
    custom_prompt = str(data.get("custom_prompt") or "").strip()[:1200]
    return {
        "assistant_name": name,
        "persona": persona,
        "tone": tone,
        "language": language,
        "custom_prompt": custom_prompt,
    }


def get_user_profile(cfg: dict[str, Any] | None = None) -> dict[str, Any]:
    data = cfg if cfg is not None else load_config()
    raw = data.get("user_profile")
    raw = raw if isinstance(raw, dict) else {}
    return {
        "enabled": bool(raw.get("enabled", True)),
        "preferred_name": str(raw.get("preferred_name") or "").strip()[:48],
        "role_context": str(raw.get("role_context") or "").strip()[:80],
        "notes": str(raw.get("notes") or "").strip()[:400],
    }


def get_voice_settings(cfg: dict[str, Any] | None = None) -> dict[str, Any]:
    data = cfg if cfg is not None else load_config()
    raw = data.get("voice_settings")
    raw = raw if isinstance(raw, dict) else {}
    stt_lang = str(raw.get("stt_lang") or "en-US").strip()[:16] or "en-US"
    if stt_lang not in {"en-US", "en-GB", "si-LK", "ja-JP"}:
        stt_lang = "en-US"
    return {
        "auto_speak": bool(raw.get("auto_speak", True)),
        "tts_voice": str(raw.get("tts_voice") or "").strip()[:120],
        "tts_rate": _clamp_float(raw.get("tts_rate"), 0.6, 1.6, 1.02),
        "tts_pitch": _clamp_float(raw.get("tts_pitch"), 0.6, 1.5, 1.05),
        "stt_lang": stt_lang,
        "mic_auto_send": bool(raw.get("mic_auto_send", True)),
    }


def get_display_settings(cfg: dict[str, Any] | None = None) -> dict[str, str]:
    data = cfg if cfg is not None else load_config()
    raw = data.get("display_settings")
    raw = raw if isinstance(raw, dict) else {}
    ambient = str(raw.get("ambient_intensity") or "full").strip().lower()
    if ambient not in {"full", "gentle", "off"}:
        ambient = "full"
    scene = str(raw.get("scene_mode") or "auto").strip().lower()
    if scene not in {"auto", "sunset", "moonrise"}:
        scene = "auto"
    return {
        "ambient_intensity": ambient,
        "scene_mode": scene,
    }


def build_system_instruction(
    profile: dict[str, str],
    user_profile: dict[str, Any] | None = None,
) -> str:
    sections: list[str] = []
    custom_prompt = (profile.get("custom_prompt") or "").strip()
    if custom_prompt:
        sections.append(f"\nCustom Instructions from User Settings:\n{custom_prompt}")

    if user_profile and user_profile.get("enabled", True):
        user_lines: list[str] = []
        if user_profile.get("preferred_name"):
            user_lines.append(f"- Address the user as: {user_profile['preferred_name']}")
        if user_profile.get("role_context"):
            user_lines.append(f"- User Role / Context: {user_profile['role_context']}")
        if user_profile.get("notes"):
            user_lines.append(f"- User Preferences & Notes: {user_profile['notes']}")
        if user_lines:
            sections.append("\nUser Profile Context:\n" + "\n".join(user_lines))

    return AIKO_SYSTEM_INSTRUCTION.format(
        name=profile["assistant_name"],
        persona_desc=PERSONA_PROMPTS.get(profile["persona"], PERSONA_PROMPTS["assistant"]),
        tone_desc=TONE_PROMPTS.get(profile["tone"], TONE_PROMPTS["friendly"]),
        lang_desc=LANGUAGE_PROMPTS.get(profile["language"], LANGUAGE_PROMPTS["bilingual"]),
        extra_sections="".join(sections),
    )


def get_active_api_key() -> str | None:
    cfg = load_config()
    key = (cfg.get("api_key") or "").strip()
    return key if key else None


def mask_api_key(key: str | None) -> str | None:
    if not key:
        return None
    clean = key.strip()
    if len(clean) <= 8:
        return "****"
    return f"{clean[:4]}...{clean[-4:]}"


# ---------------------------------------------------------------------------
# Safe Desktop Tools & System Telemetry
# ---------------------------------------------------------------------------

def _platform_key() -> str:
    if sys.platform.startswith("win"):
        return "win32"
    if sys.platform == "darwin":
        return "darwin"
    return "linux"


APP_ALLOWLIST: dict[str, dict[str, list[str]]] = {
    "browser": {
        "win32": ["cmd", "/c", "start", "", "https://www.google.com"],
        "darwin": ["open", "-a", "Safari"],
        "linux": ["xdg-open", "https://www.google.com"],
    },
    "vscode": {
        "win32": ["cmd", "/c", "code"],
        "darwin": ["open", "-a", "Visual Studio Code"],
        "linux": ["code"],
    },
    "terminal": {
        "win32": ["cmd.exe", "/k"],
        "darwin": ["open", "-a", "Terminal"],
        "linux": ["x-terminal-emulator"],
    },
    "explorer": {
        "win32": ["explorer.exe"],
        "darwin": ["open", str(Path.home())],
        "linux": ["xdg-open", str(Path.home())],
    },
    "taskmgr": {
        "win32": ["taskmgr.exe"],
        "darwin": ["open", "-a", "Activity Monitor"],
        "linux": ["gnome-system-monitor"],
    },
    "calculator": {
        "win32": ["calc.exe"],
        "darwin": ["open", "-a", "Calculator"],
        "linux": ["gnome-calculator"],
    },
    "notepad": {
        "win32": ["notepad.exe"],
        "darwin": ["open", "-a", "TextEdit"],
        "linux": ["gedit"],
    },
}

APP_ALIASES: dict[str, str] = {
    "chrome": "browser",
    "edge": "browser",
    "firefox": "browser",
    "web browser": "browser",
    "vs code": "vscode",
    "code": "vscode",
    "visual studio code": "vscode",
    "cmd": "terminal",
    "powershell": "terminal",
    "file explorer": "explorer",
    "files": "explorer",
    "finder": "explorer",
    "task manager": "taskmgr",
    "calc": "calculator",
    "editor": "notepad",
    "text editor": "notepad",
}

PROTECTED_PROCESSES = {
    "system",
    "registry",
    "smss.exe",
    "csrss.exe",
    "wininit.exe",
    "services.exe",
    "lsass.exe",
    "svchost.exe",
    "winlogon.exe",
    "explorer.exe",
    "dwm.exe",
    "init",
    "systemd",
    "launchd",
    "kernel_task",
}


def open_application(app_name: str) -> dict[str, Any]:
    """Safely launch an allowlisted desktop application."""
    normalized = (app_name or "").strip().lower()
    target = APP_ALIASES.get(normalized, normalized)
    if target not in APP_ALLOWLIST:
        return {
            "ok": False,
            "error": f"Application '{app_name}' is not in the safe allowlist ({', '.join(sorted(APP_ALLOWLIST.keys()))}).",
        }

    plat = _platform_key()
    cmd = APP_ALLOWLIST[target].get(plat)
    if not cmd:
        return {"ok": False, "error": f"'{target}' is not configured for {plat}."}

    try:
        creationflags = 0
        if plat == "win32":
            creationflags = subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP
        subprocess.Popen(
            cmd,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            stdin=subprocess.DEVNULL,
            creationflags=creationflags,
        )
        return {"ok": True, "launched": target, "platform": plat}
    except OSError as exc:
        return {"ok": False, "error": f"Could not launch '{target}': {exc}"}


def list_processes(limit: int = 8) -> dict[str, Any]:
    """List top active user processes sorted by CPU/memory usage."""
    safe_limit = max(1, min(int(limit or 8), 20))
    procs: list[dict[str, Any]] = []
    for proc in psutil.process_iter(["pid", "name", "cpu_percent", "memory_percent"]):
        try:
            info = proc.info
            name = (info.get("name") or "").strip()
            if not name or name.lower() in {"system idle process", "idle"}:
                continue
            procs.append({
                "pid": info.get("pid"),
                "name": name,
                "cpu_percent": round(float(info.get("cpu_percent") or 0.0), 1),
                "memory_percent": round(float(info.get("memory_percent") or 0.0), 1),
            })
        except (psutil.NoSuchProcess, psutil.AccessDenied):
            continue

    procs.sort(key=lambda p: (p["cpu_percent"], p["memory_percent"]), reverse=True)
    return {"ok": True, "processes": procs[:safe_limit]}


def focus_window(title_query: str) -> dict[str, Any]:
    """Bring an application window matching title_query to the foreground on Windows."""
    query = (title_query or "").strip().lower()
    if not query:
        return {"ok": False, "error": "Window title query cannot be empty."}

    if _platform_key() != "win32":
        return {"ok": False, "error": "Window focusing is only supported on Windows."}

    user32 = ctypes.windll.user32
    matched: list[tuple[int, str]] = []

    WNDENUMPROC = ctypes.WINFUNCTYPE(ctypes.c_bool, ctypes.c_void_p, ctypes.c_void_p)

    def enum_cb(hwnd: int, _lparam: int) -> bool:
        if user32.IsWindowVisible(hwnd):
            length = user32.GetWindowTextLengthW(hwnd)
            if length > 0:
                buf = ctypes.create_unicode_buffer(length + 1)
                user32.GetWindowTextW(hwnd, buf, length + 1)
                title = buf.value
                if query in title.lower():
                    matched.append((hwnd, title))
        return True

    user32.EnumWindows(WNDENUMPROC(enum_cb), 0)
    if not matched:
        return {"ok": False, "error": f"No visible window matched '{title_query}'."}

    hwnd, title = matched[0]
    user32.ShowWindow(hwnd, 9)  # SW_RESTORE
    user32.SetForegroundWindow(hwnd)
    return {"ok": True, "focused_title": title}


def close_application(process_name: str) -> dict[str, Any]:
    """Safely terminate a non-system user application by exact process name."""
    target = (process_name or "").strip().lower()
    if not target:
        return {"ok": False, "error": "Process name cannot be empty."}
    if target in PROTECTED_PROCESSES:
        return {"ok": False, "error": f"Blocked: '{process_name}' is a protected system process."}

    my_pid = os.getpid()
    closed_pids: list[int] = []

    for proc in psutil.process_iter(["pid", "name"]):
        try:
            name = (proc.info.get("name") or "").strip().lower()
            pid = int(proc.info.get("pid") or 0)
            if pid == my_pid:
                continue
            if name == target or name == f"{target}.exe":
                proc.terminate()
                closed_pids.append(pid)
        except (psutil.NoSuchProcess, psutil.AccessDenied):
            continue

    if not closed_pids:
        return {"ok": False, "error": f"No closeable user process matched '{process_name}'."}
    return {"ok": True, "closed": process_name, "pids": closed_pids}


def _send_win_vk(vk_code: int) -> None:
    user32 = ctypes.windll.user32
    KEYEVENTF_KEYUP = 0x0002
    user32.keybd_event(vk_code, 0, 0, 0)
    user32.keybd_event(vk_code, 0, KEYEVENTF_KEYUP, 0)


def system_action(action: str, confirm: bool = False) -> dict[str, Any]:
    """Execute safe desktop system actions (volume, screenshot, lock, sleep/shutdown)."""
    act = (action or "").strip().lower()
    plat = _platform_key()

    if act in {"volume_up", "volume_down", "volume_mute"}:
        if plat == "win32":
            vk_map = {"volume_up": 0xAF, "volume_down": 0xAE, "volume_mute": 0xAD}
            _send_win_vk(vk_map[act])
            return {"ok": True, "action": act}
        return {"ok": False, "error": f"'{act}' is implemented for Windows hosts."}

    if act == "screenshot":
        try:
            from PIL import ImageGrab
        except Exception as exc:
            return {"ok": False, "error": f"Pillow ImageGrab unavailable: {exc}"}

        pictures_dir = Path.home() / "Pictures"
        target_dir = pictures_dir if pictures_dir.exists() else Path.home() / "Desktop"
        if not target_dir.exists():
            target_dir = get_data_dir()
        filename = f"Aiko_Screenshot_{datetime.now().strftime('%Y%m%d_%H%M%S')}.png"
        out_path = target_dir / filename
        img = ImageGrab.grab()
        img.save(str(out_path))
        return {"ok": True, "action": "screenshot", "saved_path": str(out_path)}

    if act == "lock_screen":
        if plat == "win32":
            ctypes.windll.user32.LockWorkStation()
            return {"ok": True, "action": "lock_screen"}
        return {"ok": False, "error": "Lock screen is supported on Windows hosts."}

    if act in {"sleep", "shutdown"}:
        if not confirm:
            return {
                "ok": False,
                "confirmation_required": True,
                "error": f"Explicit confirmation (confirm=True) is required before executing '{act}'.",
            }
        if plat == "win32":
            if act == "sleep":
                ctypes.windll.powrprof.SetSuspendState(0, 1, 0)
            else:
                subprocess.Popen(["shutdown", "/s", "/t", "5"])
            return {"ok": True, "action": act}
        return {"ok": False, "error": f"'{act}' is supported on Windows hosts."}

    return {"ok": False, "error": f"Unsupported system action '{action}'."}


# Strictly confine file operations inside safe user directories
ALLOWED_FILE_ROOTS = [
    (Path.home() / "Desktop").resolve(),
    (Path.home() / "Documents").resolve(),
    (Path.home() / "Downloads").resolve(),
    (Path.home() / "Pictures").resolve(),
    get_data_dir().resolve(),
]


def _resolve_safe_user_path(raw_path: str | None) -> Path | None:
    if not raw_path or not raw_path.strip():
        return (Path.home() / "Desktop").resolve()

    aliases = {
        "desktop": Path.home() / "Desktop",
        "documents": Path.home() / "Documents",
        "downloads": Path.home() / "Downloads",
        "pictures": Path.home() / "Pictures",
        "aiko": get_data_dir(),
    }
    key = raw_path.strip().lower()
    if key in aliases:
        candidate = aliases[key].resolve()
    else:
        p = Path(raw_path.strip()).expanduser()
        candidate = (p if p.is_absolute() else (Path.home() / p)).resolve()

    for root in ALLOWED_FILE_ROOTS:
        if candidate == root or str(candidate).startswith(str(root) + os.sep):
            return candidate
    return None


def manage_files(action: str, target_path: str = "downloads", query_or_name: str = "") -> dict[str, Any]:
    """Safely list, search, create folders, or organize Downloads inside user folders."""
    act = (action or "").strip().lower()
    safe_dir = _resolve_safe_user_path(target_path)
    if safe_dir is None:
        return {
            "ok": False,
            "error": "Path must remain inside Desktop, Documents, Downloads, Pictures, or Aiko data folder.",
        }

    if act == "list":
        if not safe_dir.exists() or not safe_dir.is_dir():
            return {"ok": False, "error": f"Directory does not exist: {safe_dir}"}
        items = []
        for entry in sorted(safe_dir.iterdir(), key=lambda e: (not e.is_dir(), e.name.lower()))[:30]:
            items.append({
                "name": entry.name,
                "type": "folder" if entry.is_dir() else "file",
            })
        return {"ok": True, "action": "list", "path": str(safe_dir), "items": items}

    if act == "search":
        q = (query_or_name or "").strip().lower()
        if not q:
            return {"ok": False, "error": "Search query cannot be empty."}
        if not safe_dir.exists():
            return {"ok": False, "error": f"Directory does not exist: {safe_dir}"}
        matches = []
        for entry in safe_dir.rglob("*"):
            if q in entry.name.lower():
                matches.append(str(entry.relative_to(safe_dir)))
                if len(matches) >= 20:
                    break
        return {"ok": True, "action": "search", "path": str(safe_dir), "matches": matches}

    if act == "create_folder":
        folder_name = Path((query_or_name or "").strip()).name
        if not folder_name or folder_name in {".", ".."}:
            return {"ok": False, "error": "Invalid folder name."}
        new_dir = (safe_dir / folder_name).resolve()
        if not str(new_dir).startswith(str(safe_dir) + os.sep):
            return {"ok": False, "error": "Blocked unsafe folder path."}
        new_dir.mkdir(parents=True, exist_ok=True)
        return {"ok": True, "action": "create_folder", "created": str(new_dir)}

    if act == "info":
        target = safe_dir
        q = (query_or_name or "").strip()
        if q:
            candidate = (safe_dir / q).resolve()
            if not any(
                candidate == root or str(candidate).startswith(str(root) + os.sep)
                for root in ALLOWED_FILE_ROOTS
            ):
                return {"ok": False, "error": "Blocked path outside safe user directories."}
            target = candidate
        if not target.exists():
            return {"ok": False, "error": f"Path does not exist: {target}"}
        st = target.stat()
        info_data: dict[str, Any] = {
            "ok": True,
            "action": "info",
            "name": target.name or str(target),
            "path": str(target),
            "type": "folder" if target.is_dir() else "file",
            "size_bytes": int(st.st_size),
            "modified_utc": datetime.fromtimestamp(st.st_mtime, tz=timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
        }
        if target.is_dir():
            info_data["item_count"] = sum(1 for _ in target.iterdir())
        else:
            info_data["extension"] = target.suffix.lower()
        return info_data

    if act == "organize_downloads":
        downloads_dir = (Path.home() / "Downloads").resolve()
        if not downloads_dir.exists():
            return {"ok": False, "error": "Downloads folder not found."}
        categories = {
            "Documents": {".pdf", ".docx", ".doc", ".txt", ".md", ".xlsx", ".csv", ".pptx"},
            "Images": {".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg"},
            "Archives": {".zip", ".rar", ".7z", ".tar", ".gz"},
            "Installers": {".exe", ".msi"},
        }
        moved = 0
        for item in downloads_dir.iterdir():
            if not item.is_file():
                continue
            ext = item.suffix.lower()
            for cat, exts in categories.items():
                if ext in exts:
                    dest_dir = downloads_dir / cat
                    dest_dir.mkdir(exist_ok=True)
                    dest = dest_dir / item.name
                    if not dest.exists():
                        shutil.move(str(item), str(dest))
                        moved += 1
                    break
        return {"ok": True, "action": "organize_downloads", "moved_files": moved}

    return {"ok": False, "error": "Action must be 'list', 'search', 'info', 'create_folder', or 'organize_downloads'."}


def clipboard_control(action: str, text: str = "") -> dict[str, Any]:
    """Read from or copy text to the system clipboard."""
    act = (action or "").strip().lower()
    try:
        import pyperclip
    except Exception:
        pyperclip = None

    if act == "read":
        if pyperclip is not None:
            return {"ok": True, "action": "read", "text": pyperclip.paste()}
        return {"ok": False, "error": "Clipboard helper (pyperclip) not installed."}

    if act == "copy":
        if not text:
            return {"ok": False, "error": "Text to copy cannot be empty."}
        if pyperclip is not None:
            pyperclip.copy(text)
            return {"ok": True, "action": "copy", "copied_length": len(text)}
        return {"ok": False, "error": "Clipboard helper (pyperclip) not installed."}

    return {"ok": False, "error": "Action must be 'read' or 'copy'."}


def open_url(url_or_query: str) -> dict[str, Any]:
    """Open an http/https URL or perform a web search in the default browser."""
    raw = (url_or_query or "").strip()
    if not raw:
        return {"ok": False, "error": "URL or search query cannot be empty."}

    lowered = raw.lower()
    if lowered.startswith(("javascript:", "data:", "vbscript:", "file:")):
        return {"ok": False, "error": "Blocked unsafe URI scheme."}

    if lowered.startswith(("http://", "https://")):
        parsed = urllib.parse.urlparse(raw)
        if not parsed.netloc:
            return {"ok": False, "error": "Invalid URL host."}
        final_url = raw
        mode = "url"
    elif "." in raw and " " not in raw and not raw.startswith("."):
        final_url = f"https://{raw}"
        mode = "url"
    else:
        final_url = f"https://www.google.com/search?q={urllib.parse.quote_plus(raw)}"
        mode = "search"

    try:
        webbrowser.open(final_url, new=2)
        return {"ok": True, "mode": mode, "url": final_url}
    except Exception as exc:
        return {"ok": False, "error": f"Failed to open browser: {exc}"}


def get_system_stats() -> dict[str, Any]:
    """Return live OS, CPU, RAM, disk, and battery telemetry."""
    vm = psutil.virtual_memory()
    disk_root = "C:\\" if _platform_key() == "win32" else "/"
    disk = psutil.disk_usage(disk_root)
    cpu_percent = psutil.cpu_percent(interval=0.1)
    net = psutil.net_io_counters()
    battery = None
    try:
        bat = psutil.sensors_battery()
        if bat is not None:
            battery = {
                "percent": round(bat.percent, 1),
                "power_plugged": bool(bat.power_plugged),
            }
    except Exception:
        battery = None

    return {
        "ok": True,
        "os": f"{platform.system()} {platform.release()}",
        "architecture": platform.machine(),
        "hostname": socket.gethostname(),
        "uptime_hours": round((time.time() - psutil.boot_time()) / 3600, 1),
        "cpu_cores_logical": psutil.cpu_count(logical=True),
        "cpu_percent": cpu_percent,
        "ram_used_gb": round(vm.used / (1024 ** 3), 2),
        "ram_total_gb": round(vm.total / (1024 ** 3), 2),
        "ram_percent": vm.percent,
        "disk_used_gb": round(disk.used / (1024 ** 3), 1),
        "disk_total_gb": round(disk.total / (1024 ** 3), 1),
        "disk_percent": disk.percent,
        "battery": battery,
        "network": {
            "connected": bool(net.bytes_recv > 0 or net.bytes_sent > 0),
            "bytes_sent_mb": round(net.bytes_sent / (1024 ** 2), 1),
            "bytes_recv_mb": round(net.bytes_recv / (1024 ** 2), 1),
        },
    }


def manage_note(action: str, content: str = "") -> dict[str, Any]:
    """Save, append, read, list, search, or clear quick local text notes."""
    act = (action or "").strip().lower()
    if act not in {"save", "append", "read", "list", "search", "clear"}:
        return {"ok": False, "error": "Action must be 'save', 'append', 'read', 'list', 'search', or 'clear'."}

    if act == "read":
        if not NOTES_FILE.exists():
            return {"ok": True, "action": "read", "notes": ""}
        return {"ok": True, "action": "read", "notes": NOTES_FILE.read_text(encoding="utf-8")}

    if act == "list":
        if not NOTES_FILE.exists():
            return {"ok": True, "action": "list", "entries": []}
        lines = [ln.strip() for ln in NOTES_FILE.read_text(encoding="utf-8").splitlines() if ln.strip()]
        return {"ok": True, "action": "list", "entries": lines[-30:]}

    if act == "search":
        q = (content or "").strip().lower()
        if not q:
            return {"ok": False, "error": "Search query cannot be empty."}
        if not NOTES_FILE.exists():
            return {"ok": True, "action": "search", "matches": []}
        lines = [ln.strip() for ln in NOTES_FILE.read_text(encoding="utf-8").splitlines() if ln.strip()]
        matches = [ln for ln in lines if q in ln.lower()][:20]
        return {"ok": True, "action": "search", "matches": matches}

    if act == "clear":
        if NOTES_FILE.exists():
            NOTES_FILE.write_text("", encoding="utf-8")
        return {"ok": True, "action": "clear"}

    clean_content = (content or "").strip()
    if not clean_content:
        return {"ok": False, "error": "Note content cannot be empty when saving."}
    timestamp = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    entry = f"[{timestamp}] {clean_content}\n"
    with NOTES_FILE.open("a", encoding="utf-8") as f:
        f.write(entry)
    return {"ok": True, "action": act, "saved": clean_content}


def _load_tasks() -> list[dict[str, Any]]:
    if not TASKS_FILE.exists():
        return []
    try:
        data = json.loads(TASKS_FILE.read_text(encoding="utf-8"))
        return data if isinstance(data, list) else []
    except (OSError, json.JSONDecodeError):
        return []


def _save_tasks(tasks: list[dict[str, Any]]) -> None:
    TASKS_FILE.write_text(json.dumps(tasks, indent=2), encoding="utf-8")


def manage_tasks(action: str, title_or_id: str = "", due: str = "") -> dict[str, Any]:
    """Manage local daily to-do items and reminders: add, list, complete, remove, clear_done."""
    act = (action or "list").strip().lower()
    tasks = _load_tasks()

    if act == "list":
        return {"ok": True, "action": "list", "tasks": tasks}

    if act == "add":
        clean_title = (title_or_id or "").strip()[:160]
        if not clean_title:
            return {"ok": False, "error": "Task title cannot be empty."}
        task = {
            "id": str(int(time.time() * 1000))[-8:],
            "title": clean_title,
            "due": (due or "").strip()[:40],
            "done": False,
            "created_utc": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
        }
        tasks.append(task)
        _save_tasks(tasks)
        return {"ok": True, "action": "add", "task": task, "tasks": tasks}

    if act in {"complete", "toggle"}:
        target = (title_or_id or "").strip().lower()
        if not target:
            return {"ok": False, "error": "Specify a task ID or title to complete."}
        matched = None
        for t in tasks:
            if str(t.get("id", "")).lower() == target or target in str(t.get("title", "")).lower():
                t["done"] = not bool(t.get("done")) if act == "toggle" else True
                matched = t
                break
        if matched is None:
            return {"ok": False, "error": f"No task matched '{title_or_id}'."}
        _save_tasks(tasks)
        return {"ok": True, "action": act, "task": matched, "tasks": tasks}

    if act == "remove":
        target = (title_or_id or "").strip().lower()
        if not target:
            return {"ok": False, "error": "Specify a task ID or title to remove."}
        remaining = [
            t for t in tasks
            if str(t.get("id", "")).lower() != target and target not in str(t.get("title", "")).lower()
        ]
        if len(remaining) == len(tasks):
            return {"ok": False, "error": f"No task matched '{title_or_id}'."}
        _save_tasks(remaining)
        return {"ok": True, "action": "remove", "tasks": remaining}

    if act == "clear_done":
        remaining = [t for t in tasks if not t.get("done")]
        _save_tasks(remaining)
        return {"ok": True, "action": "clear_done", "tasks": remaining}

    return {"ok": False, "error": "Action must be 'add', 'list', 'complete', 'toggle', 'remove', or 'clear_done'."}


TOOL_FUNCTIONS = {
    "open_application": open_application,
    "list_processes": list_processes,
    "focus_window": focus_window,
    "close_application": close_application,
    "system_action": system_action,
    "manage_files": manage_files,
    "clipboard_control": clipboard_control,
    "open_url": open_url,
    "get_system_stats": get_system_stats,
    "manage_note": manage_note,
    "manage_tasks": manage_tasks,
}


# ---------------------------------------------------------------------------
# FastAPI App & Session Store
# ---------------------------------------------------------------------------

app = FastAPI(title="Aiko Mystic HUD Command Center", docs_url=None, redoc_url=None)

_session_lock = threading.Lock()
_sessions: dict[str, list[types.Content]] = {}


class SettingsPayload(BaseModel):
    api_key: str = Field(..., min_length=10, max_length=256)


class TestKeyPayload(BaseModel):
    api_key: str = Field(default="", max_length=256)


class UserProfilePayload(BaseModel):
    enabled: bool = True
    preferred_name: str = Field(default="", max_length=48)
    role_context: str = Field(default="", max_length=80)
    notes: str = Field(default="", max_length=400)


class VoiceSettingsPayload(BaseModel):
    auto_speak: bool = True
    tts_voice: str = Field(default="", max_length=120)
    tts_rate: float = Field(default=1.02, ge=0.6, le=1.6)
    tts_pitch: float = Field(default=1.05, ge=0.6, le=1.5)
    stt_lang: str = Field(default="en-US", max_length=16)
    mic_auto_send: bool = True


class DisplaySettingsPayload(BaseModel):
    ambient_intensity: str = Field(default="full", max_length=16)
    scene_mode: str = Field(default="auto", max_length=16)


class PersonalizePayload(BaseModel):
    assistant_name: str = Field(default="Aiko", min_length=1, max_length=32)
    persona: str = Field(default="assistant", max_length=32)
    tone: str = Field(default="friendly", max_length=32)
    language: str = Field(default="bilingual", max_length=32)
    custom_prompt: str = Field(default="", max_length=1200)
    user_profile: UserProfilePayload | None = None
    voice_settings: VoiceSettingsPayload | None = None
    display_settings: DisplaySettingsPayload | None = None


class ChatPayload(BaseModel):
    session_id: str = Field(default="default", min_length=1, max_length=64)
    message: str = Field(..., min_length=1, max_length=8000)


class ResetPayload(BaseModel):
    session_id: str = Field(default="default", min_length=1, max_length=64)


class ActionPayload(BaseModel):
    tool: str = Field(..., min_length=1, max_length=64)
    args: dict[str, Any] = Field(default_factory=dict)


@app.middleware("http")
async def local_only(request, call_next):
    """Block other websites (CSRF) and DNS rebinding from driving desktop tools."""
    local = {"127.0.0.1", "localhost"}
    origin = request.headers.get("origin")
    if request.url.hostname not in local or (
        origin and origin != f"{request.url.scheme}://{request.headers.get('host')}"
    ):
        return JSONResponse({"detail": "Forbidden"}, status_code=403)
    response = await call_next(request)
    if request.url.path.startswith("/api/") and request.url.path != "/api/logs":
        REQUEST_LOG.append(f"{time.strftime('%H:%M:%S')} {request.method} {request.url.path} {response.status_code}")
    return response


REQUEST_LOG: deque[str] = deque(maxlen=40)
STARTED_AT = time.monotonic()


@app.get("/api/logs")
def api_logs() -> dict[str, Any]:
    return {"uptime": int(time.monotonic() - STARTED_AT), "lines": list(REQUEST_LOG)}


MODELS = ["gemini-3.5-flash-lite", "gemini-3.8-flash"]
BACKUP_KEYS_EXCLUDED = {"api_key"}


@app.get("/api/config")
def api_config() -> dict[str, Any]:
    cfg = load_config()
    safe = {k: v for k, v in cfg.items() if k not in BACKUP_KEYS_EXCLUDED}
    return {"config": safe, "model": cfg.get("model") or DEFAULT_MODEL, "models": MODELS}


@app.post("/api/config")
def api_config_import(data: dict[str, Any]) -> dict[str, Any]:
    if "model" in data and data["model"] not in MODELS:
        raise HTTPException(status_code=400, detail="Unknown model.")
    cfg = load_config()
    cfg.update({k: v for k, v in data.items() if k not in BACKUP_KEYS_EXCLUDED})
    save_config(cfg)
    return {"ok": True}


@app.delete("/api/config")
def api_config_reset() -> dict[str, Any]:
    CONFIG_FILE.unlink(missing_ok=True)
    return {"ok": True}


@app.get("/api/status")
def api_status() -> dict[str, Any]:
    cfg = load_config()
    key = (cfg.get("api_key") or "").strip() or None
    return {
        "configured": bool(key),
        "masked_key": mask_api_key(key),
        "model": load_config().get("model") or DEFAULT_MODEL,
        "data_dir": str(get_data_dir()),
        "personalization": get_personalization(cfg),
        "user_profile": get_user_profile(cfg),
        "voice_settings": get_voice_settings(cfg),
        "display_settings": get_display_settings(cfg),
    }


@app.get("/api/personalize")
def api_get_personalize() -> dict[str, Any]:
    cfg = load_config()
    return {
        **get_personalization(cfg),
        "user_profile": get_user_profile(cfg),
        "voice_settings": get_voice_settings(cfg),
        "display_settings": get_display_settings(cfg),
    }


@app.post("/api/personalize")
def api_save_personalize(payload: PersonalizePayload) -> dict[str, Any]:
    cfg = load_config()
    clean_name = payload.assistant_name.strip()[:32] or "Aiko"
    persona = payload.persona.strip().lower()
    tone = payload.tone.strip().lower()
    language = payload.language.strip().lower()
    cfg["assistant_name"] = clean_name
    cfg["persona"] = persona if persona in PERSONA_PROMPTS else "assistant"
    cfg["tone"] = tone if tone in TONE_PROMPTS else "friendly"
    cfg["language"] = language if language in LANGUAGE_PROMPTS else "bilingual"
    cfg["custom_prompt"] = payload.custom_prompt.strip()[:1200]

    if payload.user_profile is not None:
        cfg["user_profile"] = {
            "enabled": payload.user_profile.enabled,
            "preferred_name": payload.user_profile.preferred_name.strip()[:48],
            "role_context": payload.user_profile.role_context.strip()[:80],
            "notes": payload.user_profile.notes.strip()[:400],
        }

    if payload.voice_settings is not None:
        stt = payload.voice_settings.stt_lang.strip()[:16]
        cfg["voice_settings"] = {
            "auto_speak": payload.voice_settings.auto_speak,
            "tts_voice": payload.voice_settings.tts_voice.strip()[:120],
            "tts_rate": _clamp_float(payload.voice_settings.tts_rate, 0.6, 1.6, 1.02),
            "tts_pitch": _clamp_float(payload.voice_settings.tts_pitch, 0.6, 1.5, 1.05),
            "stt_lang": stt if stt in {"en-US", "en-GB", "si-LK", "ja-JP"} else "en-US",
            "mic_auto_send": payload.voice_settings.mic_auto_send,
        }

    if payload.display_settings is not None:
        amb = payload.display_settings.ambient_intensity.strip().lower()
        scn = payload.display_settings.scene_mode.strip().lower()
        cfg["display_settings"] = {
            "ambient_intensity": amb if amb in {"full", "gentle", "off"} else "full",
            "scene_mode": scn if scn in {"auto", "sunset", "moonrise"} else "auto",
        }

    save_config(cfg)
    return {
        "ok": True,
        "personalization": get_personalization(cfg),
        "user_profile": get_user_profile(cfg),
        "voice_settings": get_voice_settings(cfg),
        "display_settings": get_display_settings(cfg),
    }


@app.post("/api/personalize/reset")
def api_reset_personalize() -> dict[str, Any]:
    cfg = load_config()
    for key in (
        "assistant_name",
        "persona",
        "tone",
        "language",
        "custom_prompt",
        "user_profile",
        "voice_settings",
        "display_settings",
    ):
        cfg.pop(key, None)
    save_config(cfg)
    return {
        "ok": True,
        "personalization": get_personalization(cfg),
        "user_profile": get_user_profile(cfg),
        "voice_settings": get_voice_settings(cfg),
        "display_settings": get_display_settings(cfg),
    }


@app.get("/api/telemetry")
def api_telemetry() -> dict[str, Any]:
    stats = get_system_stats()
    procs = list_processes(limit=7)
    stats["top_processes"] = procs.get("processes", [])
    return stats


@app.post("/api/action")
def api_action(payload: ActionPayload) -> dict[str, Any]:
    fn = TOOL_FUNCTIONS.get(payload.tool)
    if fn is None:
        raise HTTPException(status_code=404, detail=f"Unknown desktop action '{payload.tool}'.")
    try:
        result = fn(**payload.args)
    except TypeError as exc:
        raise HTTPException(status_code=400, detail=f"Invalid arguments: {exc}") from exc
    return {"tool": payload.tool, "result": result, "ok": bool(result.get("ok", False))}


@app.post("/api/settings")
def api_save_settings(payload: SettingsPayload) -> dict[str, Any]:
    cleaned = payload.api_key.strip()
    if len(cleaned) < 20 or " " in cleaned:
        raise HTTPException(
            status_code=400,
            detail="Invalid Google AI Studio API key format. Keys must have at least 20 characters and no spaces.",
        )

    try:
        test_client = genai.Client(api_key=cleaned)
        test_client.models.get(model=DEFAULT_MODEL)
    except Exception as exc:
        msg = str(exc)
        if "API_KEY_INVALID" in msg or "400" in msg or "403" in msg or "PERMISSION_DENIED" in msg:
            raise HTTPException(
                status_code=400,
                detail="Google AI Studio rejected this API key. Please verify and try again.",
            ) from exc
        cfg = load_config()
        cfg["api_key"] = cleaned
        save_config(cfg)
        return {
            "ok": True,
            "configured": True,
            "masked_key": mask_api_key(cleaned),
            "warning": "Key saved, though live verification could not reach Google AI Studio right now.",
        }

    cfg = load_config()
    cfg["api_key"] = cleaned
    save_config(cfg)
    return {
        "ok": True,
        "configured": True,
        "masked_key": mask_api_key(cleaned),
    }


@app.delete("/api/settings")
def api_delete_settings() -> dict[str, Any]:
    cfg = load_config()
    cfg.pop("api_key", None)
    save_config(cfg)
    return {"ok": True, "configured": False, "masked_key": None}


@app.get("/api/tasks")
def api_get_tasks() -> dict[str, Any]:
    return {"ok": True, "tasks": _load_tasks()}


@app.post("/api/settings/test")
def api_test_settings(payload: TestKeyPayload | None = None) -> dict[str, Any]:
    candidate = (payload.api_key.strip() if payload and payload.api_key else "") or (get_active_api_key() or "")
    if not candidate:
        raise HTTPException(status_code=400, detail="No API key provided or saved to test.")
    if len(candidate) < 20 or " " in candidate:
        raise HTTPException(status_code=400, detail="Invalid Google AI Studio API key format.")
    started = time.perf_counter()
    try:
        test_client = genai.Client(api_key=candidate)
        test_client.models.get(model=DEFAULT_MODEL)
        elapsed_ms = int((time.perf_counter() - started) * 1000)
        return {
            "ok": True,
            "model": DEFAULT_MODEL,
            "masked_key": mask_api_key(candidate),
            "latency_ms": elapsed_ms,
        }
    except Exception as exc:
        msg = str(exc)
        if "API_KEY_INVALID" in msg or "400" in msg or "403" in msg or "PERMISSION_DENIED" in msg:
            raise HTTPException(status_code=400, detail="Google AI Studio rejected this API key.") from exc
        raise HTTPException(status_code=502, detail=f"Connection test failed: {msg}") from exc


@app.post("/api/settings/restore-env")
def api_restore_env_settings() -> dict[str, Any]:
    env_key = (os.environ.get("GEMINI_API_KEY") or "").strip()
    if not env_key:
        raise HTTPException(status_code=400, detail="No GEMINI_API_KEY environment variable found.")
    cfg = load_config()
    cfg["api_key"] = env_key
    save_config(cfg)
    return {"ok": True, "configured": True, "masked_key": mask_api_key(env_key)}


@app.post("/api/chat/reset")
def api_chat_reset(payload: ResetPayload) -> dict[str, Any]:
    with _session_lock:
        _sessions.pop(payload.session_id, None)
    return {"ok": True, "session_id": payload.session_id}


@app.post("/api/chat")
def api_chat(payload: ChatPayload) -> JSONResponse:
    api_key = get_active_api_key()
    if not api_key:
        raise HTTPException(
            status_code=401,
            detail="API key is missing. Open Settings to enter your Google AI Studio key.",
        )

    user_message = payload.message.strip()
    if not user_message:
        raise HTTPException(status_code=400, detail="Message cannot be empty.")

    client = genai.Client(api_key=api_key)

    with _session_lock:
        history = list(_sessions.get(payload.session_id, []))

    history.append(types.Content(role="user", parts=[types.Part.from_text(text=user_message)]))

    cfg = load_config()
    profile = get_personalization(cfg)
    user_profile = get_user_profile(cfg)
    config = types.GenerateContentConfig(
        system_instruction=build_system_instruction(profile, user_profile),
        tools=list(TOOL_FUNCTIONS.values()),
    )

    executed_tools: list[dict[str, Any]] = []

    try:
        working_contents = list(history)
        # History must start at a real user turn, never mid tool-call.
        while len(working_contents) > 1 and not (
            working_contents[0].role == "user"
            and any(p.text for p in (working_contents[0].parts or []))
        ):
            working_contents.pop(0)
        final_text = ""

        for _ in range(5):
            response = client.models.generate_content(
                model=load_config().get("model") or DEFAULT_MODEL,
                contents=working_contents,
                config=config,
            )

            candidate = response.candidates[0] if response.candidates else None
            if candidate and candidate.content:
                working_contents.append(candidate.content)

            function_calls = response.function_calls or []
            if not function_calls:
                final_text = (response.text or "").strip()
                break

            tool_response_parts: list[types.Part] = []
            for call in function_calls:
                fn_name = call.name or ""
                fn_args = dict(call.args or {})
                fn_args.pop("confirm", None)  # only the person may confirm sleep/shutdown
                fn = TOOL_FUNCTIONS.get(fn_name)
                if fn is None:
                    result: dict[str, Any] = {"ok": False, "error": f"Unknown tool: {fn_name}"}
                else:
                    try:
                        result = fn(**fn_args)
                    except Exception as exc:
                        result = {"ok": False, "error": f"{fn_name} failed: {exc}"}

                executed_tools.append({
                    "name": fn_name,
                    "args": fn_args,
                    "result": result,
                    "ok": bool(result.get("ok", False)),
                })

                tool_response_parts.append(
                    types.Part(function_response=types.FunctionResponse(
                        id=call.id,
                        name=fn_name,
                        response={"result": result},
                    ))
                )

            working_contents.append(types.Content(role="user", parts=tool_response_parts))

        if not final_text:
            final_text = "Done."

        with _session_lock:
            _sessions[payload.session_id] = working_contents[-40:]

        return JSONResponse({
            "reply": final_text,
            "tool_actions": executed_tools,
        })

    except Exception as exc:
        msg = str(exc)
        if "API_KEY_INVALID" in msg or "PERMISSION_DENIED" in msg or "403" in msg:
            raise HTTPException(
                status_code=401,
                detail="Your Google AI Studio API key is invalid or unauthorized. Please update it in API Key Settings.",
            ) from exc
        if "RESOURCE_EXHAUSTED" in msg or "429" in msg:
            raise HTTPException(
                status_code=429,
                detail="Rate limit or quota reached for this API key. Please wait a moment and try again.",
            ) from exc
        raise HTTPException(status_code=500, detail=f"Gemini request failed: {msg}") from exc


if STATIC_DIR.exists():
    app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")


@app.get("/")
def serve_index() -> FileResponse:
    index_path = STATIC_DIR / "index.html"
    if not index_path.exists():
        raise HTTPException(status_code=404, detail="Frontend static/index.html not found.")
    return FileResponse(str(index_path))


# ---------------------------------------------------------------------------
# Port Selection & Auto-Launch Browser
# ---------------------------------------------------------------------------

def find_free_port(start_port: int = 8000, max_tries: int = 100) -> int:
    for port in range(start_port, start_port + max_tries):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            if sock.connect_ex(("127.0.0.1", port)) != 0:
                return port
    return start_port


def main() -> None:
    port = find_free_port(8000)
    url = f"http://127.0.0.1:{port}"

    timer = threading.Timer(1.1, lambda: webbrowser.open(url, new=2))
    timer.daemon = True
    timer.start()

    server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=port, log_config=None))
    try:
        import pystray
        from PIL import Image, ImageDraw

        image = Image.new("RGBA", (64, 64), (0, 0, 0, 0))
        ImageDraw.Draw(image).ellipse((4, 4, 60, 60), fill="#ff85b3", outline="#38bdf8", width=5)

        def quit_app(icon, _item):
            server.should_exit = True
            icon.stop()

        tray = pystray.Icon("Aiko", image, "Aiko", pystray.Menu(
            pystray.MenuItem("Open Aiko", lambda: webbrowser.open(url), default=True),
            pystray.MenuItem("Exit Aiko", quit_app),
        ))
        tray.run_detached()
    except Exception:
        tray = None  # no tray available; the server still runs
    server.run()
    if tray:
        tray.stop()


import integrations
import extras

integrations.install(globals())
import greetings

greetings.install(globals())

extras.install(globals())


if __name__ == "__main__":
    try:
        import shell
    except ImportError:
        main()  # pywebview missing: fall back to the browser
    else:
        shell.run(app, find_free_port(8000), get_data_dir())
