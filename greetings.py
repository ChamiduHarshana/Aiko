"""Welcome / goodbye messages and clean shutdown."""
import os
import threading
import time

DEFAULTS = {"welcome": "Welcome back {name}! {assistant} is online and ready to help.",
            "goodbye": "Goodbye {name}! Take care and see you soon.",
            "welcome_voice": True, "goodbye_voice": True}


def install(g: dict) -> None:
    app, load, save = g["app"], g["load_config"], g["save_config"]

    def current() -> dict:
        cfg = load()
        data = {**DEFAULTS, **cfg.get("greetings", {})}
        names = {"assistant": g["get_personalization"](cfg).get("assistant_name") or "Aiko",
                 "name": g["get_user_profile"](cfg).get("preferred_name") or ""}
        for key in ("welcome", "goodbye"):
            text = data[key]
            for tag, value in names.items():
                text = text.replace("{" + tag + "}", value)
            data[key + "_text"] = text.replace(" !", "!")
        return data

    def log_goodbye() -> None:
        g["REQUEST_LOG"].append(f"{time.strftime('%H:%M:%S')} {current()['goodbye_text']}")

    @app.get("/api/greetings")
    def get_greetings():
        return current()

    @app.post("/api/greetings")
    def set_greetings(body: dict):
        cfg = load()
        cfg["greetings"] = {k: (bool(body[k]) if isinstance(v, bool) else str(body[k])[:300])
                            for k, v in DEFAULTS.items() if k in body}
        save(cfg)
        return current()

    @app.post("/api/goodbye")
    def goodbye():
        log_goodbye()
        return {"ok": True}

    @app.post("/api/shutdown")
    def shutdown():
        log_goodbye()
        quit_app = getattr(app.state, "quit", None)  # set by shell.py
        if quit_app:
            threading.Thread(target=quit_app, daemon=True).start()
        else:
            threading.Timer(4, os._exit, [0]).start()
        return {"ok": True}
