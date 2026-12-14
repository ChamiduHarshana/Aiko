"""GitHub, WhatsApp Web and YouTube connections."""
import functools
import json
import re
import webbrowser
from urllib.error import HTTPError, URLError
from urllib.parse import quote, quote_plus, urlparse
from urllib.request import Request, urlopen


def install(g: dict) -> None:
    app, load, save = g["app"], g["load_config"], g["save_config"]
    g["BACKUP_KEYS_EXCLUDED"].add("github_token")  # never exported or imported

    def gh(path: str, body: dict | None = None):
        token = load().get("github_token")
        if not token:
            raise ValueError("Add a GitHub token in Settings > Connections.")
        req = Request("https://api.github.com" + path, data=json.dumps(body).encode() if body else None,
                      headers={"Authorization": f"Bearer {token}", "Accept": "application/vnd.github+json", "User-Agent": "Aiko"})
        try:
            with urlopen(req, timeout=15) as res:
                return json.load(res)
        except HTTPError as exc:
            raise ValueError(f"GitHub returned {exc.code}. Check the token permissions, repo name or rate limit.") from exc
        except URLError as exc:
            raise ValueError("Cannot reach GitHub. Check your internet connection.") from exc

    def safe(fn):
        @functools.wraps(fn)
        def wrapper(*args, **kwargs):
            try:
                return fn(*args, **kwargs)
            except ValueError as exc:
                return {"ok": False, "error": str(exc)}
        return wrapper

    def full_name(repo: str) -> str:
        name = repo if "/" in repo else f"{load().get('github_user', '')}/{repo}"
        if not re.fullmatch(r"[A-Za-z0-9-]+/(?!\.\.?$)[A-Za-z0-9._-]+", name):
            raise ValueError("Use a repository name like owner/repo.")
        return name

    def brief(item: dict) -> dict:
        title = item.get("full_name") or item.get("title") or item.get("commit", {}).get("message", "")[:100]
        return {"title": title, "url": item.get("html_url"), "pull_request": "pull_request" in item}

    def github_repos(starred: bool = False, search: str = "") -> dict:
        """List the user's updated or starred GitHub repositories, or search their own repositories."""
        if search:
            items = gh(f"/search/repositories?q={quote_plus(search + ' user:' + load().get('github_user', ''))}&per_page=15")["items"]
        else:
            items = gh("/user/starred?per_page=15" if starred else "/user/repos?sort=updated&per_page=15")
        return {"ok": True, "items": [brief(i) for i in items]}

    def github_repo(repo: str, view: str = "details") -> dict:
        """Show a GitHub repo. view is one of: details, commits, issues (includes pull requests)."""
        name = full_name(repo)
        if view in ("commits", "issues"):
            return {"ok": True, "items": [brief(i) for i in gh(f"/repos/{name}/{view}?per_page=10")]}
        d = gh(f"/repos/{name}")
        return {"ok": True, **{k: d.get(k) for k in ("full_name", "description", "language", "stargazers_count", "open_issues_count", "html_url")}}

    def github_create_issue(repo: str, title: str, body: str = "", confirm: bool = False) -> dict:
        """Create a GitHub issue. The user is asked to confirm first."""
        name = full_name(repo)
        if confirm is not True:
            return {"ok": False, "confirmation_required": True, "error": "Waiting for the user to press Confirm."}
        return {"ok": True, "url": gh(f"/repos/{name}/issues", {"title": title, "body": body})["html_url"]}

    def whatsapp_open(contact: str = "", message: str = "", confirm: bool = False) -> dict:
        """Open WhatsApp Web, or pre-fill a message to a saved contact name or phone number."""
        if not contact and not message:
            webbrowser.open("https://web.whatsapp.com")
            return {"ok": True}
        saved = {k.lower(): v for k, v in load().get("wa_contacts", {}).items()}
        number = re.sub(r"[\s+()-]", "", saved.get(contact.strip().lower(), contact))
        if not re.fullmatch(r"[1-9]\d{7,14}", number):
            raise ValueError("Unknown contact. Save it in Settings, or give the number with country code.")
        if confirm is not True:
            return {"ok": False, "confirmation_required": True, "error": "Waiting for the user to press Confirm."}
        webbrowser.open(f"https://wa.me/{number}?text={quote(message)}")
        return {"ok": True, "note": "Draft opened. The user still has to press send in WhatsApp."}

    def youtube_open(query: str = "") -> dict:
        """Open YouTube, search it for a topic, or open a YouTube video URL. Empty opens the saved channel or home."""
        target = query.strip() or load().get("youtube_home") or "https://www.youtube.com"
        url = urlparse(target)
        if not (url.scheme == "https" and url.hostname in ("youtube.com", "www.youtube.com", "youtu.be")):
            target = "https://www.youtube.com/results?search_query=" + quote_plus(target)
        webbrowser.open(target)
        return {"ok": True, "opened": target}

    for fn in (github_repos, github_repo, github_create_issue, whatsapp_open, youtube_open):
        g["TOOL_FUNCTIONS"][fn.__name__] = safe(fn)

    @app.get("/api/connections")
    def get_connections():
        c = load()
        return {"github_user": c.get("github_user", ""), "has_token": bool(c.get("github_token")),
                "wa_contacts": c.get("wa_contacts", {}), "youtube_home": c.get("youtube_home", "")}

    @app.post("/api/connections")
    def set_connections(body: dict):
        cfg = load()
        for key in ("github_user", "github_token", "wa_contacts", "youtube_home"):
            if key in body:
                cfg[key] = body[key]
        save(cfg)
        return {"ok": True}

    @app.get("/api/connections/github/test")
    @safe
    def test_github():
        return {"ok": True, "login": gh("/user")["login"]}
