"""Workspace presets, snippet vault, audit log and read-only developer tools."""
import functools
import json
import subprocess
import time
from pathlib import Path

PRESETS = {
    "Work": "Be professional and action-oriented.",
    "Coding": "Act as a senior developer. Give runnable code and brief reasons.",
    "Study": "Act as a patient tutor. Explain step by step with examples.",
    "Personal": "Be warm and casual.",
}


def install(g: dict) -> None:
    app, data = g["app"], g["get_data_dir"]()
    audit, vault = data / "aiko_audit.log", data / "aiko_snippets.json"

    def safe_dir(folder: str) -> Path:
        path = Path(folder).expanduser().resolve()
        if not any(path.is_relative_to(root) for root in g["ALLOWED_FILE_ROOTS"]):
            raise ValueError("Folder must be inside Desktop, Documents, Downloads or Pictures.")
        return path

    def recent_files(folder: str = "~/Downloads") -> dict:
        """List the 10 most recently changed files in a safe folder."""
        files = [p for p in safe_dir(folder).iterdir() if p.is_file()]
        files.sort(key=lambda p: p.stat().st_mtime, reverse=True)
        return {"ok": True, "files": [p.name for p in files[:10]]}

    def git_status(folder: str) -> dict:
        """Show git status and diff summary of a repository, to draft commit messages."""
        out = []
        for args in (["status", "--short", "--branch"], ["diff", "--no-ext-diff", "--no-textconv", "--stat", "HEAD"]):
            run = subprocess.run(["git", "-c", "core.fsmonitor=false", "-C", str(safe_dir(folder)), *args],
                                 capture_output=True, text=True, timeout=10, stdin=subprocess.DEVNULL,
                                 creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
            out.append(run.stdout or run.stderr)
        return {"ok": True, "output": "\n".join(out)[:4000]}

    def listening_ports() -> dict:
        """List local listening ports and the processes that own them."""
        import psutil
        rows = []
        for c in psutil.net_connections("inet"):
            if c.status == psutil.CONN_LISTEN:
                try:
                    name = psutil.Process(c.pid).name() if c.pid else "?"
                except psutil.Error:
                    name = "?"
                rows.append(f"{c.laddr.port} {name} (pid {c.pid})")
        return {"ok": True, "ports": sorted(set(rows))[:60]}

    def logged(name, fn):
        @functools.wraps(fn)
        def wrapper(*args, **kwargs):
            with audit.open("a", encoding="utf-8") as f:
                f.write(f"{time.strftime('%F %T')} {name} {str(kwargs)[:120]}\n")
            return fn(*args, **kwargs)
        return wrapper

    tools = g["TOOL_FUNCTIONS"]
    tools.update(recent_files=recent_files, git_status=git_status, listening_ports=listening_ports)
    for name, fn in list(tools.items()):
        tools[name] = logged(name, fn)

    build = g["build_system_instruction"]

    def build_with_preset(*args):
        cfg = g["load_config"]()
        extra = PRESETS.get(cfg.get("workspace"), "")
        if cfg.get("concise"):
            extra += " Keep replies very short and low-effort to read."
        return f"{build(*args)}\n{extra}"

    g["build_system_instruction"] = build_with_preset

    def read_snippets() -> list:
        return json.loads(vault.read_text(encoding="utf-8")) if vault.exists() else []

    @app.get("/api/audit")
    def get_audit():
        return {"lines": audit.read_text(encoding="utf-8").splitlines()[-30:] if audit.exists() else []}

    @app.get("/api/snippets")
    def get_snippets(q: str = ""):
        return {"items": [s for s in read_snippets() if q.lower() in s.lower()]}

    @app.post("/api/snippets")
    def add_snippet(body: dict):
        vault.write_text(json.dumps(read_snippets() + [str(body.get("text", ""))[:4000]], ensure_ascii=False), encoding="utf-8")
        return {"ok": True}
