import "dotenv/config";
import { execFileSync } from "child_process";
import express from "express";
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import { createServer as createViteServer } from "vite";
import {
  GoogleGenAI,
  Type,
  type Content,
  type FunctionDeclaration,
} from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL_NAME = "gemini-4-hydrogen";
const CONFIG_FILE = path.join(__dirname, "aiko_config.json");
const NOTES_FILE = path.join(__dirname, "aiko_notes.txt");
const TASKS_FILE = path.join(__dirname, "aiko_tasks.json");
const WORKSPACE_DIR = path.join(__dirname, "aiko_workspace");

const PERSONA_PROMPTS: Record<string, string> = {
  assistant:
    "Aiko Friendly — warm, sharp, capable Japanese-anime-inspired desktop assistant who speaks naturally in clear English.",
  coder:
    "Sharp Tech Lead — focused full-stack software engineer helping with clean architecture, debugging, and terminal workflows.",
  executive:
    "Calm Focus — serene productivity companion organizing notes, downloads, and daily priorities without clutter.",
  analyst:
    "Analytical — structured systems diagnostics specialist focused on live telemetry, facts, and step-by-step clarity.",
};

const TONE_PROMPTS: Record<string, string> = {
  friendly: "Warm, encouraging, approachable, and natural.",
  sharp: "Sharp, concise, high-signal, and action-first with zero fluff.",
  analytical: "Calm, structured, objective, and detail-oriented.",
};

const LANGUAGE_PROMPTS: Record<string, string> = {
  english: "Respond in clear English.",
  sinhala: "Respond primarily in natural Sinhala (සිංහල), keeping technical identifiers clear.",
  bilingual:
    "Respond in clear English, and reply fluently in Sinhala (සිංහල) whenever the user writes in Sinhala.",
};

interface PersonalizationProfile {
  assistant_name: string;
  persona: "assistant" | "coder" | "analyst" | "executive";
  tone: "friendly" | "sharp" | "analytical";
  language: "english" | "sinhala" | "bilingual";
  custom_prompt: string;
}

interface UserProfileSettings {
  enabled: boolean;
  preferred_name: string;
  role_context: string;
  notes: string;
}

interface VoiceSettings {
  auto_speak: boolean;
  tts_voice: string;
  tts_rate: number;
  tts_pitch: number;
  stt_lang: string;
  mic_auto_send: boolean;
}

interface DisplaySettings {
  ambient_intensity: "full" | "gentle" | "off";
  scene_mode: "auto" | "sunset" | "moonrise";
}

interface AikoConfig {
  api_key?: string;
  cleared_by_user?: boolean;
  assistant_name?: string;
  persona?: string;
  tone?: string;
  language?: string;
  custom_prompt?: string;
  user_profile?: Partial<UserProfileSettings>;
  voice_settings?: Partial<VoiceSettings>;
  display_settings?: Partial<DisplaySettings>;
}

function loadConfig(): AikoConfig {
  try {
    if (!fs.existsSync(CONFIG_FILE)) return {};
    return JSON.parse(fs.readFileSync(CONFIG_FILE, "utf-8")) as AikoConfig;
  } catch {
    return {};
  }
}

function saveConfig(cfg: AikoConfig): void {
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(cfg, null, 2), "utf-8");
}

function clampFloat(val: unknown, low: number, high: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Number(Math.max(low, Math.min(high, n)).toFixed(2));
}

function getPersonalization(cfg?: AikoConfig): PersonalizationProfile {
  const data = cfg ?? loadConfig();
  const assistant_name = (data.assistant_name || "Aiko").trim().slice(0, 32) || "Aiko";
  const rawPersona = (data.persona || "assistant").trim().toLowerCase();
  const persona = (
    rawPersona in PERSONA_PROMPTS ? rawPersona : "assistant"
  ) as PersonalizationProfile["persona"];
  const rawTone = (data.tone || "friendly").trim().toLowerCase();
  const tone = (
    rawTone in TONE_PROMPTS ? rawTone : "friendly"
  ) as PersonalizationProfile["tone"];
  const rawLang = (data.language || "bilingual").trim().toLowerCase();
  const language = (
    rawLang in LANGUAGE_PROMPTS ? rawLang : "bilingual"
  ) as PersonalizationProfile["language"];
  const custom_prompt = String(data.custom_prompt || "").trim().slice(0, 1200);
  return { assistant_name, persona, tone, language, custom_prompt };
}

function getUserProfile(cfg?: AikoConfig): UserProfileSettings {
  const data = cfg ?? loadConfig();
  const raw = data.user_profile && typeof data.user_profile === "object" ? data.user_profile : {};
  return {
    enabled: raw.enabled !== undefined ? Boolean(raw.enabled) : true,
    preferred_name: String(raw.preferred_name || "").trim().slice(0, 48),
    role_context: String(raw.role_context || "").trim().slice(0, 80),
    notes: String(raw.notes || "").trim().slice(0, 400),
  };
}

function getVoiceSettings(cfg?: AikoConfig): VoiceSettings {
  const data = cfg ?? loadConfig();
  const raw = data.voice_settings && typeof data.voice_settings === "object" ? data.voice_settings : {};
  const rawStt = String(raw.stt_lang || "en-US").trim().slice(0, 16);
  const stt_lang = ["en-US", "en-GB", "si-LK", "ja-JP"].includes(rawStt) ? rawStt : "en-US";
  return {
    auto_speak: raw.auto_speak !== undefined ? Boolean(raw.auto_speak) : true,
    tts_voice: String(raw.tts_voice || "").trim().slice(0, 120),
    tts_rate: clampFloat(raw.tts_rate, 0.6, 1.6, 1.02),
    tts_pitch: clampFloat(raw.tts_pitch, 0.6, 1.5, 1.05),
    stt_lang,
    mic_auto_send: raw.mic_auto_send !== undefined ? Boolean(raw.mic_auto_send) : true,
  };
}

function getDisplaySettings(cfg?: AikoConfig): DisplaySettings {
  const data = cfg ?? loadConfig();
  const raw = data.display_settings && typeof data.display_settings === "object" ? data.display_settings : {};
  const amb = String(raw.ambient_intensity || "full").trim().toLowerCase();
  const scn = String(raw.scene_mode || "auto").trim().toLowerCase();
  return {
    ambient_intensity: (["full", "gentle", "off"].includes(amb) ? amb : "full") as DisplaySettings["ambient_intensity"],
    scene_mode: (["auto", "sunset", "moonrise"].includes(scn) ? scn : "auto") as DisplaySettings["scene_mode"],
  };
}

function buildSystemInstruction(
  profile: PersonalizationProfile,
  userProfile?: UserProfileSettings
): string {
  const extraParts: string[] = [];
  if (profile.custom_prompt) {
    extraParts.push(`\nCustom Instructions from User Settings:\n${profile.custom_prompt}`);
  }
  if (userProfile?.enabled) {
    const lines: string[] = [];
    if (userProfile.preferred_name) {
      lines.push(`- Address the user as: ${userProfile.preferred_name}`);
    }
    if (userProfile.role_context) {
      lines.push(`- User Role / Context: ${userProfile.role_context}`);
    }
    if (userProfile.notes) {
      lines.push(`- User Preferences & Notes: ${userProfile.notes}`);
    }
    if (lines.length > 0) {
      extraParts.push(`\nUser Profile Context:\n${lines.join("\n")}`);
    }
  }

  return `You are ${profile.assistant_name}, a sharp, friendly, capable Japanese-anime-inspired desktop AI assistant.
Active Persona: ${PERSONA_PROMPTS[profile.persona]}
Active Tone of Voice: ${TONE_PROMPTS[profile.tone]}
Preferred Language: ${LANGUAGE_PROMPTS[profile.language]}
Speak naturally so responses read cleanly in the console and sound clear via voice synthesis.
Core Assistant Capabilities:
- Code explainer, debugger & clean snippet generator
- Text summarizer, rewriter & English/Sinhala translator
- Structured daily/project planner & breakdown engine
You have comprehensive, safety-guarded desktop tools:
- open_application, list_processes, focus_window, close_application
- system_action (volume_up, volume_down, volume_mute, screenshot, lock_screen, sleep, shutdown)
- manage_files (list, search, info, create_folder, organize_downloads)
- manage_note (save, append, read, list, search, clear)
- manage_tasks (add, list, complete, remove, clear_done)
- clipboard_control (read, copy), open_url, get_system_stats
Always ask for explicit confirmation before calling system_action with sleep or shutdown (confirm=true).
Keep answers crisp, helpful, and structured.${extraParts.join("")}`;
}

function getEffectiveKey(): {
  key: string | null;
  source: "config" | "env" | "none";
  hasEnvFallback: boolean;
} {
  const cfg = loadConfig();
  const envKey = (process.env.GEMINI_API_KEY || "").trim();
  const hasEnvFallback = envKey.length > 0;

  if (cfg.api_key && cfg.api_key.trim().length > 0) {
    return { key: cfg.api_key.trim(), source: "config", hasEnvFallback };
  }
  if (!cfg.cleared_by_user && hasEnvFallback) {
    return { key: envKey, source: "env", hasEnvFallback };
  }
  return { key: null, source: "none", hasEnvFallback };
}

function maskKey(key: string | null): string | null {
  if (!key) return null;
  const clean = key.trim();
  if (clean.length <= 8) return "****";
  return `${clean.slice(0, 4)}...${clean.slice(-4)}`;
}

function createGeminiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

// Ensure sandbox workspace folders exist for file management demos
function ensureWorkspace() {
  const downloads = path.join(WORKSPACE_DIR, "Downloads");
  const docs = path.join(WORKSPACE_DIR, "Documents");
  const desktop = path.join(WORKSPACE_DIR, "Desktop");
  const pictures = path.join(WORKSPACE_DIR, "Pictures");
  [downloads, docs, desktop, pictures].forEach((dir) => {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  });
  const sampleReport = path.join(downloads, "project-brief.txt");
  const sampleSpec = path.join(downloads, "hud-notes.md");
  if (!fs.existsSync(sampleReport) && !fs.existsSync(path.join(downloads, "Documents", "project-brief.txt"))) {
    fs.writeFileSync(sampleReport, "Aiko Command Center Workspace Brief\n", "utf-8");
  }
  if (!fs.existsSync(sampleSpec) && !fs.existsSync(path.join(downloads, "Documents", "hud-notes.md"))) {
    fs.writeFileSync(sampleSpec, "# HUD Architecture Notes\n", "utf-8");
  }
}

let serverClipboard = "";

// ---------------------------------------------------------------------------
// Telemetry & Safe Desktop Tools
// ---------------------------------------------------------------------------

function readCpuPercentSample(): number {
  const load = os.loadavg()[0] || 0;
  const cores = Math.max(1, os.cpus().length);
  const pct = Math.min(100, Math.max(2, Math.round((load / cores) * 1000) / 10));
  return pct;
}

function getSystemStats(): Record<string, unknown> {
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMem = totalMem - freeMem;

  let diskTotalGb = 0;
  let diskUsedGb = 0;
  let diskPercent = 0;
  try {
    const stat = fs.statfsSync("/");
    const total = stat.blocks * stat.bsize;
    const free = stat.bavail * stat.bsize;
    const used = total - free;
    diskTotalGb = Number((total / 1024 ** 3).toFixed(1));
    diskUsedGb = Number((used / 1024 ** 3).toFixed(1));
    diskPercent = total > 0 ? Number(((used / total) * 100).toFixed(1)) : 0;
  } catch {
    // ignore if unsupported
  }

  const nets = os.networkInterfaces();
  const connected = Object.values(nets).some((list) =>
    (list || []).some((addr) => !addr.internal)
  );

  return {
    ok: true,
    os: `${os.type()} ${os.release()}`,
    architecture: os.arch(),
    hostname: os.hostname(),
    uptime_hours: Number((os.uptime() / 3600).toFixed(1)),
    cpu_cores_logical: os.cpus().length,
    cpu_percent: readCpuPercentSample(),
    ram_used_gb: Number((usedMem / 1024 ** 3).toFixed(2)),
    ram_total_gb: Number((totalMem / 1024 ** 3).toFixed(2)),
    ram_percent: Number(((usedMem / totalMem) * 100).toFixed(1)),
    disk_used_gb: diskUsedGb,
    disk_total_gb: diskTotalGb,
    disk_percent: diskPercent,
    battery: null,
    network: { connected },
  };
}

function listProcesses(limit = 7): Record<string, unknown> {
  const safeLimit = Math.max(1, Math.min(Number(limit) || 7, 20));
  try {
    const out = execFileSync(
      "ps",
      ["-eo", "pid,comm,%cpu,%mem", "--sort=-%cpu"],
      { encoding: "utf-8" }
    );
    const lines = out.trim().split("\n").slice(1);
    const processes = lines
      .map((line) => {
        const parts = line.trim().split(/\s+/);
        if (parts.length < 4) return null;
        return {
          pid: Number(parts[0]),
          name: parts[1],
          cpu_percent: Number(parts[2]) || 0,
          memory_percent: Number(parts[3]) || 0,
        };
      })
      .filter((p): p is NonNullable<typeof p> => p !== null)
      .slice(0, safeLimit);

    return { ok: true, processes };
  } catch {
    return {
      ok: true,
      processes: [
        { pid: process.pid, name: "node", cpu_percent: 1.2, memory_percent: 0.8 },
      ],
    };
  }
}

const APP_ALLOWLIST = new Set([
  "browser",
  "vscode",
  "terminal",
  "explorer",
  "taskmgr",
  "calculator",
  "notepad",
]);

const APP_ALIASES: Record<string, string> = {
  chrome: "browser",
  edge: "browser",
  firefox: "browser",
  "web browser": "browser",
  "vs code": "vscode",
  code: "vscode",
  "visual studio code": "vscode",
  cmd: "terminal",
  powershell: "terminal",
  "file explorer": "explorer",
  files: "explorer",
  "task manager": "taskmgr",
  calc: "calculator",
  editor: "notepad",
};

const PROTECTED_PROCESSES = new Set([
  "system",
  "csrss.exe",
  "lsass.exe",
  "svchost.exe",
  "winlogon.exe",
  "explorer.exe",
  "init",
  "systemd",
  "node",
  "tsx",
]);

function openApplication(appName: string): Record<string, unknown> {
  const normalized = (appName || "").trim().toLowerCase();
  const target = APP_ALIASES[normalized] || normalized;
  if (!APP_ALLOWLIST.has(target)) {
    return {
      ok: false,
      error: `Application '${appName}' is not in the safe allowlist (${Array.from(APP_ALLOWLIST).sort().join(", ")}).`,
    };
  }
  return {
    ok: true,
    launched: target,
    preview_mode: true,
    detail: `Verified '${target}' in safe allowlist (executes natively in Windows Aiko.exe).`,
  };
}

function focusWindow(titleQuery: string): Record<string, unknown> {
  const q = (titleQuery || "").trim();
  if (!q) return { ok: false, error: "Window title query cannot be empty." };
  return {
    ok: true,
    focused_title: q,
    preview_mode: true,
    detail: `Window focus for '${q}' queued (native Win32 SetForegroundWindow runs in Aiko.exe).`,
  };
}

function closeApplication(processName: string): Record<string, unknown> {
  const target = (processName || "").trim().toLowerCase();
  if (!target) return { ok: false, error: "Process name cannot be empty." };
  if (PROTECTED_PROCESSES.has(target)) {
    return {
      ok: false,
      error: `Blocked: '${processName}' is a protected system or host process.`,
    };
  }
  return {
    ok: true,
    closed: processName,
    preview_mode: true,
    detail: `Safe termination validated for '${processName}' (executes locally in Windows Aiko.exe).`,
  };
}

function systemAction(action: string, confirm = false): Record<string, unknown> {
  const act = (action || "").trim().toLowerCase();
  const allowed = new Set([
    "volume_up",
    "volume_down",
    "volume_mute",
    "screenshot",
    "lock_screen",
    "sleep",
    "shutdown",
  ]);
  if (!allowed.has(act)) {
    return { ok: false, error: `Unsupported system action '${action}'.` };
  }
  if ((act === "sleep" || act === "shutdown") && !confirm) {
    return {
      ok: false,
      confirmation_required: true,
      error: `Explicit confirmation (confirm=true) is required before executing '${act}'.`,
    };
  }
  return {
    ok: true,
    action: act,
    preview_mode: true,
    detail: `System action '${act}' verified (executes natively on Windows host in Aiko.exe).`,
  };
}

function resolveSafeWorkspacePath(rawTarget = "downloads"): string | null {
  ensureWorkspace();
  const key = (rawTarget || "downloads").trim().toLowerCase();
  const map: Record<string, string> = {
    desktop: path.join(WORKSPACE_DIR, "Desktop"),
    documents: path.join(WORKSPACE_DIR, "Documents"),
    downloads: path.join(WORKSPACE_DIR, "Downloads"),
    pictures: path.join(WORKSPACE_DIR, "Pictures"),
  };
  const candidate = map[key]
    ? path.resolve(map[key])
    : path.resolve(WORKSPACE_DIR, rawTarget.replace(/^[/\\]+/, ""));
  const base = path.resolve(WORKSPACE_DIR);
  if (candidate !== base && !candidate.startsWith(base + path.sep)) {
    return null;
  }
  return candidate;
}

function manageFiles(
  action: string,
  targetPath = "downloads",
  queryOrName = ""
): Record<string, unknown> {
  const act = (action || "").trim().toLowerCase();
  const safeDir = resolveSafeWorkspacePath(targetPath);
  if (!safeDir) {
    return {
      ok: false,
      error: "Path must stay inside Desktop, Documents, Downloads, or Pictures.",
    };
  }

  if (act === "list") {
    if (!fs.existsSync(safeDir)) {
      return { ok: false, error: "Directory not found." };
    }
    const items = fs.readdirSync(safeDir, { withFileTypes: true }).slice(0, 30).map((e) => ({
      name: e.name,
      type: e.isDirectory() ? "folder" : "file",
    }));
    return { ok: true, action: "list", folder: path.basename(safeDir), items };
  }

  if (act === "search") {
    const q = (queryOrName || "").trim().toLowerCase();
    if (!q) return { ok: false, error: "Search query cannot be empty." };
    const matches: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.name.toLowerCase().includes(q)) {
          matches.push(path.relative(safeDir, full));
        }
        if (entry.isDirectory() && matches.length < 20) walk(full);
      }
    };
    if (fs.existsSync(safeDir)) walk(safeDir);
    return { ok: true, action: "search", matches: matches.slice(0, 20) };
  }

  if (act === "create_folder") {
    const cleanName = path.basename((queryOrName || "").trim());
    if (!cleanName || cleanName === "." || cleanName === "..") {
      return { ok: false, error: "Invalid folder name." };
    }
    const dest = path.resolve(safeDir, cleanName);
    if (!dest.startsWith(safeDir + path.sep)) {
      return { ok: false, error: "Blocked unsafe folder path." };
    }
    fs.mkdirSync(dest, { recursive: true });
    return { ok: true, action: "create_folder", created: cleanName };
  }

  if (act === "info") {
    const cleanTarget = (queryOrName || "").trim();
    const target = cleanTarget ? path.resolve(safeDir, cleanTarget.replace(/^[/\\]+/, "")) : safeDir;
    const base = path.resolve(WORKSPACE_DIR);
    if (target !== base && !target.startsWith(base + path.sep)) {
      return { ok: false, error: "Blocked unsafe path." };
    }
    if (!fs.existsSync(target)) {
      return { ok: false, error: "File or folder not found." };
    }
    const stat = fs.statSync(target);
    const info: Record<string, unknown> = {
      ok: true,
      action: "info",
      name: path.basename(target),
      type: stat.isDirectory() ? "folder" : "file",
      size_bytes: stat.size,
      modified_utc: stat.mtime.toISOString().slice(0, 16).replace("T", " ") + " UTC",
    };
    if (stat.isDirectory()) {
      info.item_count = fs.readdirSync(target).length;
    } else {
      info.extension = path.extname(target).toLowerCase();
    }
    return info;
  }

  if (act === "organize_downloads") {
    const downloadsDir = path.join(WORKSPACE_DIR, "Downloads");
    const categories: Record<string, Set<string>> = {
      Documents: new Set([".pdf", ".docx", ".doc", ".txt", ".md", ".xlsx", ".csv"]),
      Images: new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg"]),
      Archives: new Set([".zip", ".rar", ".7z", ".tar", ".gz"]),
      Installers: new Set([".exe", ".msi"]),
    };
    let moved = 0;
    for (const entry of fs.readdirSync(downloadsDir, { withFileTypes: true })) {
      if (!entry.isFile()) continue;
      const ext = path.extname(entry.name).toLowerCase();
      for (const [cat, exts] of Object.entries(categories)) {
        if (exts.has(ext)) {
          const destDir = path.join(downloadsDir, cat);
          fs.mkdirSync(destDir, { recursive: true });
          const src = path.join(downloadsDir, entry.name);
          const dst = path.join(destDir, entry.name);
          if (!fs.existsSync(dst)) {
            fs.renameSync(src, dst);
            moved += 1;
          }
          break;
        }
      }
    }
    return { ok: true, action: "organize_downloads", moved_files: moved };
  }

  return {
    ok: false,
    error: "Action must be 'list', 'search', 'info', 'create_folder', or 'organize_downloads'.",
  };
}

function clipboardControl(action: string, text = ""): Record<string, unknown> {
  const act = (action || "").trim().toLowerCase();
  if (act === "read") {
    return { ok: true, action: "read", text: serverClipboard };
  }
  if (act === "copy") {
    if (!text) return { ok: false, error: "Text to copy cannot be empty." };
    serverClipboard = text;
    return { ok: true, action: "copy", copied_length: text.length };
  }
  return { ok: false, error: "Action must be 'read' or 'copy'." };
}

function openUrl(urlOrQuery: string): Record<string, unknown> {
  const raw = (urlOrQuery || "").trim();
  if (!raw) return { ok: false, error: "URL or search query cannot be empty." };
  const lowered = raw.toLowerCase();
  if (
    lowered.startsWith("javascript:") ||
    lowered.startsWith("data:") ||
    lowered.startsWith("vbscript:") ||
    lowered.startsWith("file:")
  ) {
    return { ok: false, error: "Blocked unsafe URI scheme." };
  }
  let finalUrl: string;
  let mode: "url" | "search";
  if (lowered.startsWith("http://") || lowered.startsWith("https://")) {
    try {
      const parsed = new URL(raw);
      if (!parsed.host) return { ok: false, error: "Invalid URL host." };
      finalUrl = parsed.toString();
      mode = "url";
    } catch {
      return { ok: false, error: "Invalid URL format." };
    }
  } else if (raw.includes(".") && !raw.includes(" ") && !raw.startsWith(".")) {
    finalUrl = `https://${raw}`;
    mode = "url";
  } else {
    finalUrl = `https://www.google.com/search?q=${encodeURIComponent(raw)}`;
    mode = "search";
  }
  return { ok: true, mode, url: finalUrl };
}

interface TaskItem {
  id: string;
  title: string;
  due: string;
  done: boolean;
  created_utc: string;
}

function loadTasks(): TaskItem[] {
  try {
    if (!fs.existsSync(TASKS_FILE)) return [];
    const parsed = JSON.parse(fs.readFileSync(TASKS_FILE, "utf-8"));
    return Array.isArray(parsed) ? (parsed as TaskItem[]) : [];
  } catch {
    return [];
  }
}

function saveTasks(tasks: TaskItem[]): void {
  fs.writeFileSync(TASKS_FILE, JSON.stringify(tasks, null, 2), "utf-8");
}

function manageTasks(action: string, titleOrId = "", due = ""): Record<string, unknown> {
  const act = (action || "list").trim().toLowerCase();
  const tasks = loadTasks();
  if (act === "list") {
    return { ok: true, action: "list", tasks };
  }
  if (act === "add") {
    const cleanTitle = (titleOrId || "").trim().slice(0, 160);
    if (!cleanTitle) return { ok: false, error: "Task title cannot be empty." };
    const task: TaskItem = {
      id: String(Date.now()).slice(-8),
      title: cleanTitle,
      due: (due || "").trim().slice(0, 40),
      done: false,
      created_utc: new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC",
    };
    tasks.push(task);
    saveTasks(tasks);
    return { ok: true, action: "add", task, tasks };
  }
  if (act === "complete" || act === "toggle") {
    const target = (titleOrId || "").trim().toLowerCase();
    if (!target) return { ok: false, error: "Specify a task ID or title." };
    const found = tasks.find(
      (t) => t.id.toLowerCase() === target || t.title.toLowerCase().includes(target)
    );
    if (!found) return { ok: false, error: `No task matched '${titleOrId}'.` };
    found.done = act === "toggle" ? !found.done : true;
    saveTasks(tasks);
    return { ok: true, action: act, task: found, tasks };
  }
  if (act === "remove") {
    const target = (titleOrId || "").trim().toLowerCase();
    if (!target) return { ok: false, error: "Specify a task ID or title." };
    const next = tasks.filter(
      (t) => t.id.toLowerCase() !== target && !t.title.toLowerCase().includes(target)
    );
    if (next.length === tasks.length) return { ok: false, error: `No task matched '${titleOrId}'.` };
    saveTasks(next);
    return { ok: true, action: "remove", tasks: next };
  }
  if (act === "clear_done") {
    const next = tasks.filter((t) => !t.done);
    saveTasks(next);
    return { ok: true, action: "clear_done", tasks: next };
  }
  return { ok: false, error: "Action must be 'add', 'list', 'complete', 'toggle', 'remove', or 'clear_done'." };
}

function manageNote(action: string, content = ""): Record<string, unknown> {
  const act = (action || "").trim().toLowerCase();
  if (act === "read") {
    const notes = fs.existsSync(NOTES_FILE) ? fs.readFileSync(NOTES_FILE, "utf-8") : "";
    return { ok: true, action: "read", notes };
  }
  if (act === "list") {
    const raw = fs.existsSync(NOTES_FILE) ? fs.readFileSync(NOTES_FILE, "utf-8") : "";
    const entries = raw.split(/\r?\n/).map((s) => s.trim()).filter(Boolean).slice(-30);
    return { ok: true, action: "list", entries };
  }
  if (act === "search") {
    const q = (content || "").trim().toLowerCase();
    if (!q) return { ok: false, error: "Search query cannot be empty." };
    const raw = fs.existsSync(NOTES_FILE) ? fs.readFileSync(NOTES_FILE, "utf-8") : "";
    const matches = raw
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter((s) => s && s.toLowerCase().includes(q))
      .slice(0, 20);
    return { ok: true, action: "search", matches };
  }
  if (act === "clear") {
    if (fs.existsSync(NOTES_FILE)) fs.writeFileSync(NOTES_FILE, "", "utf-8");
    return { ok: true, action: "clear" };
  }
  if (act === "save" || act === "append") {
    const clean = (content || "").trim();
    if (!clean) return { ok: false, error: "Note content cannot be empty." };
    const ts = new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC";
    fs.appendFileSync(NOTES_FILE, `[${ts}] ${clean}\n`, "utf-8");
    return { ok: true, action: act, saved: clean };
  }
  return { ok: false, error: "Action must be 'save', 'append', 'read', 'list', 'search', or 'clear'." };
}

const toolDeclarations: FunctionDeclaration[] = [
  {
    name: "open_application",
    description: "Safely launch an allowlisted desktop app: browser, vscode, terminal, explorer, taskmgr, calculator, notepad.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        app_name: { type: Type.STRING, description: "Allowlisted application name." },
      },
      required: ["app_name"],
    },
  },
  {
    name: "list_processes",
    description: "List top active system processes sorted by CPU usage.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        limit: { type: Type.INTEGER, description: "Max processes to return (1-20)." },
      },
    },
  },
  {
    name: "focus_window",
    description: "Bring an application window matching a title query to the foreground.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        title_query: { type: Type.STRING, description: "Partial window title to match." },
      },
      required: ["title_query"],
    },
  },
  {
    name: "close_application",
    description: "Safely close a non-system user application by process name.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        process_name: { type: Type.STRING, description: "User process name to terminate." },
      },
      required: ["process_name"],
    },
  },
  {
    name: "system_action",
    description: "Run safe desktop system actions: volume_up, volume_down, volume_mute, screenshot, lock_screen, sleep, shutdown.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: { type: Type.STRING, description: "Action name." },
        confirm: { type: Type.BOOLEAN, description: "Explicit confirmation for sleep/shutdown." },
      },
      required: ["action"],
    },
  },
  {
    name: "manage_files",
    description: "Safely list, search, info, create_folder, or organize_downloads inside Desktop, Documents, Downloads, or Pictures.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: { type: Type.STRING, description: "list, search, info, create_folder, or organize_downloads" },
        target_path: { type: Type.STRING, description: "Folder alias: downloads, desktop, documents, pictures" },
        query_or_name: { type: Type.STRING, description: "Search term, file name for info, or new folder name" },
      },
      required: ["action"],
    },
  },
  {
    name: "clipboard_control",
    description: "Read from or copy text to the clipboard.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: { type: Type.STRING, description: "read or copy" },
        text: { type: Type.STRING, description: "Text to copy when action is copy" },
      },
      required: ["action"],
    },
  },
  {
    name: "open_url",
    description: "Open a website URL or web search in the default browser.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        url_or_query: { type: Type.STRING, description: "URL or search query" },
      },
      required: ["url_or_query"],
    },
  },
  {
    name: "get_system_stats",
    description: "Return live CPU, RAM, disk, uptime, and network telemetry.",
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: "manage_note",
    description: "Save, append, read, list, search, or clear local scratchpad notes.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: { type: Type.STRING, description: "save, append, read, list, search, or clear" },
        content: { type: Type.STRING, description: "Note content for save/append, or search query" },
      },
      required: ["action"],
    },
  },
  {
    name: "manage_tasks",
    description: "Manage daily to-do tasks and reminders: add, list, complete, toggle, remove, clear_done.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: { type: Type.STRING, description: "add, list, complete, toggle, remove, or clear_done" },
        title_or_id: { type: Type.STRING, description: "Task title or ID" },
        due: { type: Type.STRING, description: "Optional due time or reminder label" },
      },
      required: ["action"],
    },
  },
];

function runTool(name: string, args: Record<string, unknown>): Record<string, unknown> {
  switch (name) {
    case "open_application":
      return openApplication(String(args.app_name || ""));
    case "list_processes":
      return listProcesses(Number(args.limit || 7));
    case "focus_window":
      return focusWindow(String(args.title_query || ""));
    case "close_application":
      return closeApplication(String(args.process_name || ""));
    case "system_action":
      return systemAction(String(args.action || ""), Boolean(args.confirm));
    case "manage_files":
      return manageFiles(
        String(args.action || ""),
        args.target_path ? String(args.target_path) : "downloads",
        args.query_or_name ? String(args.query_or_name) : ""
      );
    case "clipboard_control":
      return clipboardControl(
        String(args.action || ""),
        args.text ? String(args.text) : ""
      );
    case "open_url":
      return openUrl(String(args.url_or_query || ""));
    case "get_system_stats":
      return getSystemStats();
    case "manage_note":
      return manageNote(
        String(args.action || ""),
        args.content ? String(args.content) : ""
      );
    case "manage_tasks":
      return manageTasks(
        String(args.action || "list"),
        args.title_or_id ? String(args.title_or_id) : "",
        args.due ? String(args.due) : ""
      );
    default:
      return { ok: false, error: `Unknown tool: ${name}` };
  }
}

const sessions = new Map<string, Content[]>();

async function startServer() {
  ensureWorkspace();
  const app = express();
  app.use(express.json({ limit: "1mb" }));

  app.get("/api/status", (_req, res) => {
    const cfg = loadConfig();
    const { key, source, hasEnvFallback } = getEffectiveKey();
    res.json({
      configured: Boolean(key),
      masked_key: maskKey(key),
      source,
      has_env_fallback: hasEnvFallback,
      model: MODEL_NAME,
      personalization: getPersonalization(cfg),
      user_profile: getUserProfile(cfg),
      voice_settings: getVoiceSettings(cfg),
      display_settings: getDisplaySettings(cfg),
    });
  });

  app.get("/api/personalize", (_req, res) => {
    const cfg = loadConfig();
    res.json({
      ...getPersonalization(cfg),
      user_profile: getUserProfile(cfg),
      voice_settings: getVoiceSettings(cfg),
      display_settings: getDisplaySettings(cfg),
    });
  });

  app.post("/api/personalize", (req, res) => {
    const cfg = loadConfig();
    const nextName = String(req.body?.assistant_name || "Aiko").trim().slice(0, 32) || "Aiko";
    const nextPersona = String(req.body?.persona || "assistant").trim().toLowerCase();
    const nextTone = String(req.body?.tone || "friendly").trim().toLowerCase();
    const nextLang = String(req.body?.language || "bilingual").trim().toLowerCase();
    const nextPrompt = String(req.body?.custom_prompt || "").trim().slice(0, 1200);

    cfg.assistant_name = nextName;
    cfg.persona = nextPersona in PERSONA_PROMPTS ? nextPersona : "assistant";
    cfg.tone = nextTone in TONE_PROMPTS ? nextTone : "friendly";
    cfg.language = nextLang in LANGUAGE_PROMPTS ? nextLang : "bilingual";
    cfg.custom_prompt = nextPrompt;

    if (req.body?.user_profile && typeof req.body.user_profile === "object") {
      const up = req.body.user_profile as Record<string, unknown>;
      cfg.user_profile = {
        enabled: up.enabled !== undefined ? Boolean(up.enabled) : true,
        preferred_name: String(up.preferred_name || "").trim().slice(0, 48),
        role_context: String(up.role_context || "").trim().slice(0, 80),
        notes: String(up.notes || "").trim().slice(0, 400),
      };
    }

    if (req.body?.voice_settings && typeof req.body.voice_settings === "object") {
      const vs = req.body.voice_settings as Record<string, unknown>;
      const rawStt = String(vs.stt_lang || "en-US").trim().slice(0, 16);
      cfg.voice_settings = {
        auto_speak: vs.auto_speak !== undefined ? Boolean(vs.auto_speak) : true,
        tts_voice: String(vs.tts_voice || "").trim().slice(0, 120),
        tts_rate: clampFloat(vs.tts_rate, 0.6, 1.6, 1.02),
        tts_pitch: clampFloat(vs.tts_pitch, 0.6, 1.5, 1.05),
        stt_lang: ["en-US", "en-GB", "si-LK", "ja-JP"].includes(rawStt) ? rawStt : "en-US",
        mic_auto_send: vs.mic_auto_send !== undefined ? Boolean(vs.mic_auto_send) : true,
      };
    }

    if (req.body?.display_settings && typeof req.body.display_settings === "object") {
      const ds = req.body.display_settings as Record<string, unknown>;
      const amb = String(ds.ambient_intensity || "full").trim().toLowerCase();
      const scn = String(ds.scene_mode || "auto").trim().toLowerCase();
      cfg.display_settings = {
        ambient_intensity: (["full", "gentle", "off"].includes(amb) ? amb : "full") as DisplaySettings["ambient_intensity"],
        scene_mode: (["auto", "sunset", "moonrise"].includes(scn) ? scn : "auto") as DisplaySettings["scene_mode"],
      };
    }

    saveConfig(cfg);
    res.json({
      ok: true,
      personalization: getPersonalization(cfg),
      user_profile: getUserProfile(cfg),
      voice_settings: getVoiceSettings(cfg),
      display_settings: getDisplaySettings(cfg),
    });
  });

  app.post("/api/personalize/reset", (_req, res) => {
    const cfg = loadConfig();
    delete cfg.assistant_name;
    delete cfg.persona;
    delete cfg.tone;
    delete cfg.language;
    delete cfg.custom_prompt;
    delete cfg.user_profile;
    delete cfg.voice_settings;
    delete cfg.display_settings;
    saveConfig(cfg);
    res.json({
      ok: true,
      personalization: getPersonalization(cfg),
      user_profile: getUserProfile(cfg),
      voice_settings: getVoiceSettings(cfg),
      display_settings: getDisplaySettings(cfg),
    });
  });

  app.get("/api/telemetry", (_req, res) => {
    const stats = getSystemStats();
    const procs = listProcesses(7);
    res.json({
      ...stats,
      top_processes: procs.processes || [],
    });
  });

  app.post("/api/action", (req, res) => {
    const tool = String(req.body?.tool || "").trim();
    const args = (req.body?.args || {}) as Record<string, unknown>;
    if (!tool) {
      res.status(400).json({ detail: "Missing tool name." });
      return;
    }
    const result = runTool(tool, args);
    res.json({
      tool,
      result,
      ok: Boolean(result.ok),
    });
  });

  app.post("/api/settings", async (req, res) => {
    const rawKey = String(req.body?.api_key || "").trim();
    if (rawKey.length < 20 || rawKey.includes(" ")) {
      res.status(400).json({
        detail:
          "Invalid Google AI Studio API key format. Keys must have at least 20 characters and no spaces.",
      });
      return;
    }

    try {
      const testClient = createGeminiClient(rawKey);
      await testClient.models.get({ model: MODEL_NAME });
      const cfg = loadConfig();
      cfg.api_key = rawKey;
      cfg.cleared_by_user = false;
      saveConfig(cfg);
      res.json({
        ok: true,
        configured: true,
        masked_key: maskKey(rawKey),
        source: "config",
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (
        msg.includes("API_KEY_INVALID") ||
        msg.includes("400") ||
        msg.includes("403") ||
        msg.includes("PERMISSION_DENIED")
      ) {
        res.status(400).json({
          detail: "Google AI Studio rejected this API key. Please check your key and try again.",
        });
        return;
      }
      const cfg = loadConfig();
      cfg.api_key = rawKey;
      cfg.cleared_by_user = false;
      saveConfig(cfg);
      res.json({
        ok: true,
        configured: true,
        masked_key: maskKey(rawKey),
        source: "config",
        warning: "Key saved, though live verification could not complete right now.",
      });
    }
  });

  app.get("/api/tasks", (_req, res) => {
    res.json({ ok: true, tasks: loadTasks() });
  });

  app.post("/api/settings/test", async (req, res) => {
    const provided = String(req.body?.api_key || "").trim();
    const effective = provided || (getEffectiveKey().key || "");
    if (!effective) {
      res.status(400).json({ detail: "No API key provided or active to test." });
      return;
    }
    if (effective.length < 20 || effective.includes(" ")) {
      res.status(400).json({ detail: "Invalid Google AI Studio API key format." });
      return;
    }
    const started = Date.now();
    try {
      const testClient = createGeminiClient(effective);
      await testClient.models.get({ model: MODEL_NAME });
      res.json({
        ok: true,
        model: MODEL_NAME,
        masked_key: maskKey(effective),
        latency_ms: Date.now() - started,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (
        msg.includes("API_KEY_INVALID") ||
        msg.includes("400") ||
        msg.includes("403") ||
        msg.includes("PERMISSION_DENIED")
      ) {
        res.status(400).json({ detail: "Google AI Studio rejected this API key." });
        return;
      }
      res.status(502).json({ detail: `Connection test failed: ${msg}` });
    }
  });

  app.post("/api/settings/restore-env", (_req, res) => {
    const envKey = (process.env.GEMINI_API_KEY || "").trim();
    if (!envKey) {
      res.status(404).json({ detail: "No environment API key is available." });
      return;
    }
    const cfg = loadConfig();
    delete cfg.api_key;
    cfg.cleared_by_user = false;
    saveConfig(cfg);
    res.json({
      ok: true,
      configured: true,
      masked_key: maskKey(envKey),
      source: "env",
    });
  });

  app.delete("/api/settings", (_req, res) => {
    const cfg = loadConfig();
    delete cfg.api_key;
    cfg.cleared_by_user = true;
    saveConfig(cfg);
    res.json({
      ok: true,
      configured: false,
      masked_key: null,
      source: "none",
    });
  });

  app.post("/api/chat/reset", (req, res) => {
    const sessionId = String(req.body?.session_id || "default");
    sessions.delete(sessionId);
    res.json({ ok: true, session_id: sessionId });
  });

  app.post("/api/chat", async (req, res) => {
    const { key } = getEffectiveKey();
    if (!key) {
      res.status(401).json({
        detail: "API key is missing. Open API Key Settings to enter your Google AI Studio key.",
      });
      return;
    }

    const sessionId = String(req.body?.session_id || "default").slice(0, 64);
    const userMessage = String(req.body?.message || "").trim();
    if (!userMessage) {
      res.status(400).json({ detail: "Message cannot be empty." });
      return;
    }

    const ai = createGeminiClient(key);
    const history = [...(sessions.get(sessionId) || [])];
    const workingContents: Content[] = [
      ...history,
      { role: "user", parts: [{ text: userMessage }] },
    ];

    const executedTools: Array<{
      name: string;
      args: Record<string, unknown>;
      result: Record<string, unknown>;
      ok: boolean;
    }> = [];

    try {
      let finalText = "";

      const cfg = loadConfig();
      const profile = getPersonalization(cfg);
      const userProfile = getUserProfile(cfg);
      const systemInstruction = buildSystemInstruction(profile, userProfile);

      for (let step = 0; step < 5; step++) {
        const response = await ai.models.generateContent({
          model: MODEL_NAME,
          contents: workingContents,
          config: {
            systemInstruction,
            tools: [{ functionDeclarations: toolDeclarations }],
          },
        });

        const candidateContent = response.candidates?.[0]?.content;
        if (candidateContent) {
          workingContents.push(candidateContent);
        }

        const functionCalls = response.functionCalls;
        if (!functionCalls || functionCalls.length === 0) {
          finalText = (response.text || "").trim();
          break;
        }

        const responseParts = functionCalls.map((call) => {
          const fnName = call.name || "";
          const fnArgs = (call.args || {}) as Record<string, unknown>;
          const result = runTool(fnName, fnArgs);
          executedTools.push({
            name: fnName,
            args: fnArgs,
            result,
            ok: Boolean(result.ok),
          });
          return {
            functionResponse: {
              id: call.id,
              name: fnName,
              response: { result },
            },
          };
        });

        workingContents.push({ role: "user", parts: responseParts });
      }

      if (!finalText) finalText = "Done.";
      sessions.set(sessionId, workingContents.slice(-40));
      res.json({ reply: finalText, tool_actions: executedTools });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (
        msg.includes("API_KEY_INVALID") ||
        msg.includes("PERMISSION_DENIED") ||
        msg.includes("403")
      ) {
        res.status(401).json({
          detail: "Your Google AI Studio API key is invalid or unauthorized. Please update it in API Key Settings.",
        });
        return;
      }
      if (msg.includes("RESOURCE_EXHAUSTED") || msg.includes("429")) {
        res.status(429).json({
          detail: "Rate limit or quota reached for this API key. Please wait a moment and try again.",
        });
        return;
      }
      res.status(500).json({ detail: `Gemini request failed: ${msg}` });
    }
  });

  app.get("/api/packaging", (_req, res) => {
    const readSafe = (rel: string) => {
      try {
        return fs.readFileSync(path.join(__dirname, rel), "utf-8");
      } catch {
        return "";
      }
    };
    res.json({
      pyinstaller_command:
        'pyinstaller --noconfirm --clean --onefile --noconsole --name Aiko --add-data "static;static" --collect-all google.genai --collect-all PIL app.py',
      files: [
        { name: "README.md", language: "markdown", content: readSafe("README.md") },
        { name: "app.py", language: "python", content: readSafe("app.py") },
        { name: "static/index.html", language: "html", content: readSafe("static/index.html") },
        { name: "requirements.txt", language: "text", content: readSafe("requirements.txt") },
        { name: ".gitignore", language: "text", content: readSafe(".gitignore") },
        { name: ".github/workflows/build-exe.yml", language: "yaml", content: readSafe(".github/workflows/build-exe.yml") },
      ],
    });
  });

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("/{*splat}", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Aiko Mystic HUD Command Center listening on http://localhost:${PORT}`);
  });
}

startServer();
