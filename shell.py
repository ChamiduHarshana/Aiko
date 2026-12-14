"""Native desktop window for Aiko: main window, mini window, site windows and tray."""
import threading
import time
import webbrowser
from urllib.parse import urlparse

import uvicorn
import webview

NAMES = {"web.whatsapp.com": "WhatsApp", "wa.me": "WhatsApp", "youtube.com": "YouTube",
         "www.youtube.com": "YouTube", "youtu.be": "YouTube", "github.com": "GitHub"}


def run(app, port: int, data_dir) -> None:
    url = f"http://127.0.0.1:{port}"
    server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=port, log_config=None))
    threading.Thread(target=server.run, daemon=True).start()
    for _ in range(100):
        if server.started:
            break
        time.sleep(0.1)

    windows: dict = {}
    quitting = threading.Event()
    browser_open = webbrowser.open

    def show(name: str, target: str, **size) -> None:
        win = windows.get(name)
        if win:
            win.load_url(target)
            win.restore()
            win.show()
            return
        win = windows[name] = webview.create_window(name, target, **size)
        win.events.closed += lambda: windows.pop(name, None)

    def open_in_app(target: str, *args, **kwargs) -> bool:
        parsed = urlparse(target)
        if parsed.scheme not in ("http", "https"):
            return browser_open(target, *args, **kwargs)
        name = NAMES.get(parsed.hostname, "Aiko Web")
        show(name, target, width=480, height=720, min_size=(360, 480))
        return True

    webbrowser.open = open_in_app  # every tool that opens a link now stays inside Aiko

    def mini() -> None:
        show("Aiko Mini", url + "/static/mini.html", width=360, height=480, on_top=True)

    @app.post("/api/mini")
    def open_mini():
        mini()
        return {"ok": True}

    webview.settings["ALLOW_DOWNLOADS"] = True
    main = webview.create_window("Aiko", url, width=1280, height=800, min_size=(360, 560))

    def quit_app() -> None:
        if quitting.is_set():
            return
        quitting.set()
        try:
            main.show()
            main.evaluate_js("window.aikoGoodbye && window.aikoGoodbye()")
            time.sleep(3.5)  # let the goodbye voice finish
        finally:
            if tray:
                tray.stop()
            for win in list(webview.windows):
                win.destroy()

    app.state.quit = quit_app

    tray = None
    try:
        import pystray
        from PIL import Image, ImageDraw

        image = Image.new("RGBA", (64, 64), (0, 0, 0, 0))
        ImageDraw.Draw(image).ellipse((4, 4, 60, 60), fill="#ff85b3", outline="#38bdf8", width=5)

        tray = pystray.Icon("Aiko", image, "Aiko", pystray.Menu(
            pystray.MenuItem("Open Aiko", lambda: (main.restore(), main.show()), default=True),
            pystray.MenuItem("Mini screen", lambda: mini()),
            pystray.MenuItem("Open in browser (voice input)", lambda: browser_open(url)),
            pystray.MenuItem("Exit Aiko", lambda: quit_app()),
        ))
        tray.run_detached()
    except Exception:
        tray = None

    def on_close():
        if tray and not quitting.is_set():
            main.hide()  # keep running in the tray
            return False
        return True

    main.events.closing += on_close
    # private_mode=False keeps the WhatsApp / YouTube / GitHub logins
    webview.start(private_mode=False, storage_path=str(data_dir / "aiko_webview"))
    server.should_exit = True
    if tray:
        tray.stop()
