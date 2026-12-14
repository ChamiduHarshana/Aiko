(() => {
  const $ = (s) => document.querySelector(s);
  const el = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls || "", textContent: text || "" });
  document.head.append(el("style", "", `
  .ax{margin-top:auto;position:sticky;bottom:0;flex:0 0 auto;padding:8px;border-radius:12px;border:1px solid rgba(255,255,255,.14);background:#0b1020ee;font:11px 'JetBrains Mono',monospace;color:#dbeafe}
  .ax b{color:#ff85b3}.ax pre{height:clamp(60px,14dvh,130px);overflow-y:auto;margin:6px 0;white-space:pre-wrap;overflow-wrap:anywhere;color:#38bdf8}
  .ax input{width:100%;box-sizing:border-box;background:#060812;color:#fff;border:1px solid #a78bfa66;border-radius:6px;padding:4px 6px;font:inherit}
  .kb{flex:0 0 auto;display:grid;gap:3px;padding:4px 0}.kb div{display:flex;gap:3px;justify-content:center}
  .kb button{flex:1;min-width:0;max-width:38px;height:clamp(17px,2.7dvh,26px);padding:0;font:10px 'JetBrains Mono',monospace;color:#fff;background:#ffffff14;border:1px solid #38bdf844;border-radius:5px;cursor:pointer}
  .kb .sp{max-width:220px}.kb .on{background:#ff85b3;box-shadow:0 0 10px #ff85b3}`));
  const panel = (host, title) => {
    const box = el("div", "ax"), out = el("pre");
    box.append(el("b", "", title), out); $(host)?.append(box);
    return { box, out };
  };
  const term = panel(".left-col", "❯ Mini Terminal"), srv = panel(".right-col", "● Live Server");
  const log = (t) => { term.out.textContent = (term.out.textContent + t + "\n").slice(-4000); term.out.scrollTop = 1e9; };
  const cmd = el("input"); cmd.placeholder = "help"; cmd.setAttribute("aria-label", "Terminal command"); term.box.append(cmd);
  const api = async (url, body) => (await fetch(url, body && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).json();
  cmd.addEventListener("keydown", async (e) => {
    if (e.key !== "Enter") return;
    const [name, ...rest] = cmd.value.trim().split(/\s+/); cmd.value = ""; log("❯ " + [name, ...rest].join(" "));
    try {
      if (name === "clear") term.out.textContent = "";
      else if (name === "status" || name === "stats") {
        const d = await api(name === "status" ? "/api/status" : "/api/telemetry");
        log(JSON.stringify(name === "status" ? { model: d.model, key: d.masked_key } : d, null, 1));
      } else if (name === "open") log(JSON.stringify((await api("/api/action", { tool: "open_application", args: { app_name: rest.join(" ") } })).result));
      else log("commands: status, stats, open <app>, clear");
    } catch (err) { log("error: " + err.message); }
  });
  const poll = async () => {
    try {
      const d = await api("/api/logs");
      srv.out.textContent = `${location.host} online · up ${d.uptime}s\n` + d.lines.join("\n");
    } catch { srv.out.textContent = "server offline"; }
    setTimeout(poll, 3000);
  };
  poll();
  const kb = el("div", "kb"), keys = {};
  const input = $("#chatInput");
  const flash = (k) => { const b = keys[k.toLowerCase()]; if (!b) return; b.classList.add("on"); setTimeout(() => b.classList.remove("on"), 140); };
  ["1234567890", "qwertyuiop", "asdfghjkl", "zxcvbnm", ""].forEach((row, i) => {
    const line = el("div");
    (i === 4 ? [" "] : [...row, ...(i === 3 ? ["backspace", "enter"] : [])]).forEach((k) => {
      const b = el("button", k === " " ? "sp" : "", { backspace: "⌫", enter: "⏎", " ": "space" }[k] || k);
      b.type = "button"; keys[k] = b; line.append(b);
      b.onclick = () => {
        flash(k); if (!input) return;
        if (k === "enter") return $("#chatForm").requestSubmit();
        input.value = k === "backspace" ? input.value.slice(0, -1) : input.value + k;
        input.dispatchEvent(new Event("input", { bubbles: true }));
      };
    });
    kb.append(line);
  });
  $(".center-stage")?.append(kb);
  addEventListener("keydown", (e) => flash(e.key));
})();

(() => {
  const $ = (s) => document.querySelector(s);
  const make = (tag, text, cls) => Object.assign(document.createElement(tag), { textContent: text || "", className: cls || "" });
  const btn = (text, fn) => { const b = make("button", text, "btn"); b.type = "button"; b.onclick = fn; return b; };
  const stream = $("#chatStream"), input = $("#chatInput");
  const send = (url, method, body) => fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body && JSON.stringify(body) });
  const note = (text) => { const d = make("div", text, "ax"); d.style.whiteSpace = "pre-wrap"; stream.append(d); stream.scrollTop = stream.scrollHeight; return d; };

  // Slash commands (capture phase runs before the normal chat submit)
  document.addEventListener("submit", async (e) => {
    if (e.target.id !== "chatForm" || !input.value.startsWith("/")) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const [cmd, ...rest] = input.value.trim().split(/\s+/), arg = rest.join(" "); input.value = "";
    if (cmd === "/clear") $("#resetChatBtn").click();
    else if (cmd === "/stats") note(JSON.stringify(await (await fetch("/api/telemetry")).json(), null, 1));
    else if (cmd === "/export") download("aiko-chat.txt", stream.innerText);
    else if (cmd === "/note" && arg) { input.value = "Save this note: " + arg; e.target.requestSubmit(); }
    else if (cmd === "/search" && arg) { input.value = "Search the web for " + arg; e.target.requestSubmit(); }
    else note("/clear  /stats  /note <text>  /search <query>  /export  /help");
  }, true);

  // Confirm / Cancel for sensitive tools
  const realFetch = window.fetch;
  window.fetch = async (url, opts) => {
    const res = await realFetch(url, opts);
    if (url === "/api/chat") res.clone().json().then((d) => (d.tool_actions || []).filter((a) => a.result?.confirmation_required).forEach((a) => {
      const box = note(`Confirm ${a.name} ${JSON.stringify(a.args)}?`);
      box.append(btn("Confirm", async () => { box.textContent = JSON.stringify((await (await send("/api/action", "POST", { tool: a.name, args: { ...a.args, confirm: true } })).json()).result); }), btn("Cancel", () => box.remove()));
    })).catch(() => {});
    return res;
  };

  function download(name, text) {
    const a = Object.assign(make("a"), { href: URL.createObjectURL(new Blob([text])), download: name }); a.click();
  }

  // Double-click a message to copy it; Alt+double-click to hear it again
  stream.addEventListener("dblclick", (e) => {
    const msg = e.target.closest("#chatStream > *"); if (!msg) return;
    if (e.altKey) { speechSynthesis.cancel(); speechSynthesis.speak(new SpeechSynthesisUtterance(msg.innerText)); }
    else navigator.clipboard.writeText(msg.innerText);
  });
  stream.title = "Double-click: copy · Alt+double-click: speak";
  addEventListener("keydown", (e) => { if (e.ctrlKey && e.key === "/") { e.preventDefault(); input.focus(); } });

  // Settings: model selector + backup / import / reset
  const card = make("div", "", "ax"), select = make("select"), file = make("input");
  file.type = "file"; file.accept = ".json";
  fetch("/api/config").then((r) => r.json()).then((d) => d.models.forEach((m) => select.add(new Option(m, m, false, m === d.model))));
  select.onchange = () => send("/api/config", "POST", { model: select.value });
  file.onchange = async () => {
    try { const r = await send("/api/config", "POST", JSON.parse(await file.files[0].text())); r.ok ? location.reload() : alert("Import failed"); }
    catch { alert("Not a valid JSON file"); }
  };
  card.append(make("b", "Model & Backup "), select,
    btn("Export config", async () => download("aiko_config_backup.json", JSON.stringify((await (await fetch("/api/config")).json()).config, null, 2))),
    file,
    btn("Factory reset", async () => { if (confirm("Delete all settings, including the API key?")) { await send("/api/config", "DELETE"); location.reload(); } }));
  $(".settings-grid")?.append(card);
})();

(() => {
  const input = document.querySelector("#chatInput"), form = document.querySelector("#chatForm"), stream = document.querySelector("#chatStream");
  const get = async (url) => (await fetch(url)).json();
  const post = (url, body) => fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const note = (text) => { const d = Object.assign(document.createElement("div"), { className: "ax", textContent: text }); d.style.whiteSpace = "pre-wrap"; stream.append(d); stream.scrollTop = stream.scrollHeight; };
  const ask = (text) => { input.value = text; form.requestSubmit(); };
  const prompts = {
    meeting: "Structure these notes into Summary, Key Decisions and Action Items:", build: "Build and explain a regex, cron schedule or CLI/git command for:",
    format: "Validate and format this JSON/YAML/CSV and point out errors:", debug: "Diagnose this error or stack trace and give fix steps:",
    explain: "Explain at three levels (ELI5, practical example, deep technical):", quiz: "Make flashcards and self-test questions from:",
    draft: "Draft a clear, tone-matched message or proposal for:", tr: "Translate between English and Sinhala, keeping tech terms natural:",
    decide: "Compare with pros, cons, trade-offs and a recommendation:",
  };
  let timer;
  const commands = {
    focus: (a) => {
      clearTimeout(timer);
      if (a === "stop") return note("Focus timer stopped.");
      const min = Number(a) || 25; note(`Focus for ${min} min. /focus stop to cancel.`);
      timer = setTimeout(() => { note("Time for a break ☕"); speechSynthesis.speak(new SpeechSynthesisUtterance("Time for a break")); }, min * 60000);
    },
    brief: async () => {
      const [stats, tasks] = await Promise.all([get("/api/telemetry"), get("/api/tasks")]);
      note(`${new Date().toLocaleString()}\nSystem: ${JSON.stringify(stats)}\nTasks: ${JSON.stringify(tasks)}`);
    },
    audit: async () => note((await get("/api/audit")).lines.join("\n") || "No actions yet."),
    snip: async (a) => {
      if (a.startsWith("save ")) { await post("/api/snippets", { text: a.slice(5) }); note("Snippet saved."); }
      else note((await get("/api/snippets?q=" + encodeURIComponent(a))).items.join("\n---\n") || "No snippets.");
    },
    mode: async (a) => {
      const name = ["Work", "Coding", "Study", "Personal"].find((m) => m.toLowerCase() === a.toLowerCase());
      if (a === "short" || a === "normal") await post("/api/config", { concise: a === "short" });
      else if (name) await post("/api/config", { workspace: name });
      else return note("/mode work | coding | study | personal | short | normal");
      note("Mode set: " + a);
    },
  };
  // window capture runs before the older slash-command handler on document
  addEventListener("submit", (e) => {
    const m = e.target === form && input.value.match(/^\/(\w+)\s*([\s\S]*)$/);
    if (!m) return;
    const [, cmd, arg] = m, run = commands[cmd] || (prompts[cmd] && arg && (() => ask(`${prompts[cmd]}\n${arg}`)));
    if (cmd === "help") note("Also: " + [...Object.keys(commands), ...Object.keys(prompts)].map((c) => "/" + c).join(" "));
    if (!run) return;
    e.preventDefault(); e.stopImmediatePropagation(); input.value = ""; run(arg);
  }, true);
  input.addEventListener("input", () => speechSynthesis.cancel());
  addEventListener("keydown", (e) => {
    if (e.key === "Escape") speechSynthesis.cancel();
    if (e.altKey && ["KeyA", "KeyM"].includes(e.code)) { e.preventDefault(); document.querySelector("#micBtn")?.click(); }
  });
})();

(() => {
  const $ = (s) => document.querySelector(s);
  const make = (tag, props) => Object.assign(document.createElement(tag), props);
  const btn = (text, fn) => make("button", { type: "button", className: "btn", textContent: text, onclick: fn });
  const call = async (url, body) => (await fetch(url, body && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).json();
  const act = (tool, args = {}) => call("/api/action", { tool, args });

  const quick = make("div", { className: "ax" });
  quick.style.cssText = "margin-top:0;position:static;display:flex;gap:4px;flex-wrap:wrap";
  quick.append(btn("GitHub", () => { $("#chatInput").value = "List my recently updated GitHub repositories"; $("#chatForm").requestSubmit(); }),
    btn("WhatsApp", () => act("whatsapp_open")), btn("YouTube", () => act("youtube_open")));
  $(".left-col")?.insertBefore(quick, $(".left-col").lastElementChild);

  const card = make("div", { className: "ax" });
  card.style.cssText = "position:static;display:grid;gap:6px";
  const user = make("input", { placeholder: "GitHub username" });
  const token = make("input", { type: "password", placeholder: "GitHub token (blank = keep current)" });
  const contacts = make("textarea", { rows: 3, placeholder: "WhatsApp contacts, one per line: Name=94771234567" });
  const home = make("input", { placeholder: "YouTube channel or playlist URL (optional)" });
  const status = make("div", {});
  const load = () => call("/api/connections").then((d) => {
    user.value = d.github_user; home.value = d.youtube_home; token.value = "";
    contacts.value = Object.entries(d.wa_contacts).map((e) => e.join("=")).join("\n");
    status.textContent = d.has_token ? "GitHub token saved." : "No GitHub token.";
  });
  card.append(make("b", { textContent: "Connections" }), user, token, contacts, home,
    btn("Save", async () => {
      const wa = Object.fromEntries(contacts.value.split("\n").map((l) => l.split("=").map((p) => p.trim())).filter((p) => p[0] && p[1]));
      await call("/api/connections", { github_user: user.value.trim(), youtube_home: home.value.trim(), wa_contacts: wa, ...(token.value && { github_token: token.value.trim() }) });
      await load();
    }),
    btn("Test GitHub Connection", async () => { const r = await call("/api/connections/github/test"); status.textContent = r.ok ? "Connected as " + r.login : r.error; }),
    btn("Clear GitHub token", async () => { await call("/api/connections", { github_token: "" }); await load(); }),
    status);
  $(".settings-grid")?.append(card);
  load();
})();

(() => {
  const b = Object.assign(document.createElement("button"), { type: "button", className: "btn", textContent: "Mini" });
  b.onclick = async () => { const r = await fetch("/api/mini", { method: "POST" }); if (!r.ok) window.open("/static/mini.html", "aiko-mini", "width=360,height=480"); };
  [...document.querySelectorAll(".left-col .ax button")].pop()?.parentElement.append(b);
})();

(() => {
  const $ = (s) => document.querySelector(s);
  const make = (tag, props) => Object.assign(document.createElement(tag), props);
  const btn = (text, fn) => make("button", { type: "button", className: "btn", textContent: text, onclick: fn });
  const call = async (url, body) => (await fetch(url, body && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).json();
  let g, exiting = false;

  // aikoSpeak already respects mute and auto-speak, and animates the orb
  const speak = (text) => window.aikoSpeak?.(text);
  const welcome = () => {
    if (!g.welcome_voice) return;
    speak(g.welcome_text);
    setTimeout(() => {
      if (speechSynthesis.speaking) return;
      // autoplay blocked: speak on the first click instead
      addEventListener("click", () => speak(g.welcome_text), { once: true });
    }, 900);
  };
  window.aikoGoodbye = () => {
    exiting = true;
    window.aikoSay?.(g.goodbye_text);
    if (g.goodbye_voice) speak(g.goodbye_text);
  };
  addEventListener("pagehide", () => {
    if (exiting || !g) return;
    if (g.goodbye_voice) speak(g.goodbye_text);
    navigator.sendBeacon("/api/goodbye");
  });

  const card = make("div", { className: "ax" });
  card.style.cssText = "position:static;display:grid;gap:6px";
  const hello = make("input", {}), bye = make("input", {});
  const helloOn = make("input", { type: "checkbox" }), byeOn = make("input", { type: "checkbox" });
  const toggle = (box, text) => { const l = make("label", {}); l.append(box, " " + text); return l; };
  const fill = () => { hello.value = g.welcome; bye.value = g.goodbye; helloOn.checked = g.welcome_voice; byeOn.checked = g.goodbye_voice; };
  card.append(make("b", { textContent: "Greetings  ({name}, {assistant})" }), hello, toggle(helloOn, "Welcome voice"), bye, toggle(byeOn, "Goodbye voice"),
    btn("Save", async () => { g = await call("/api/greetings", { welcome: hello.value, goodbye: bye.value, welcome_voice: helloOn.checked, goodbye_voice: byeOn.checked }); fill(); }),
    btn("Reset Greeting Defaults", async () => { g = await call("/api/greetings", {}); fill(); }),
    btn("Replay Welcome", () => speak(g.welcome_text)),
    btn("Exit Aiko", async () => { window.aikoGoodbye(); await call("/api/shutdown", {}); }));
  $(".settings-grid")?.append(card);

  call("/api/greetings").then((data) => {
    g = data; fill();
    setTimeout(() => { window.aikoSay?.(g.welcome_text); welcome(); }, 1200); // after voice settings load
  });
})();
