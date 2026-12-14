import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Calculator,
  Camera,
  CheckCircle2,
  Circle,
  ClipboardCopy,
  Code2,
  Download,
  ExternalLink,
  FileText,
  FolderOpen,
  KeyRound,
  Lock,
  Mic,
  MicOff,
  Monitor,
  Moon,
  NotebookPen,
  Package,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Settings,
  Snowflake,
  Sparkles,
  Sun,
  Terminal,
  Trash2,
  Volume1,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from "lucide-react";
import type {
  PersonalizationState,
  UserProfileState,
  VoiceSettingsState,
} from "./components/ApiKeyModal";
import {
  OceanTwilightBackdrop,
  type AmbientIntensity,
  type SceneMode,
} from "./components/OceanTwilightBackdrop";
import { PackagingModal } from "./components/PackagingModal";
import { SettingsTab } from "./components/SettingsTab";
import { UniversalOrb, type OrbState } from "./components/UniversalOrb";

interface ToolAction {
  name: string;
  args: Record<string, unknown>;
  result: Record<string, unknown>;
  ok: boolean;
}

interface ChatMessage {
  id: string;
  role: "user" | "aiko";
  text: string;
  timestamp: string;
  toolActions?: ToolAction[];
}

interface StatusResponse {
  configured: boolean;
  masked_key: string | null;
  source: "config" | "env" | "none";
  has_env_fallback: boolean;
  personalization?: PersonalizationState;
  user_profile?: UserProfileState;
  voice_settings?: VoiceSettingsState;
}

interface TelemetryData {
  cpu_percent: number;
  ram_percent: number;
  disk_percent: number;
  uptime_hours: number;
  battery: { percent: number; power_plugged: boolean } | null;
}

interface TaskItem {
  id: string;
  title: string;
  due: string;
  done: boolean;
  created_utc: string;
}

interface SpeechRecognitionEventLike {
  results: {
    [index: number]: {
      [index: number]: {
        transcript: string;
      };
    };
  };
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const QUICK_PROMPTS = [
  {
    label: "System Check",
    prompt: "Check live CPU, RAM, disk, and battery status.",
  },
  {
    label: "Calm Focus Plan",
    prompt: "Give me a calm 3-step plan for my next deep work session.",
  },
  {
    label: "Sort Downloads",
    prompt: "Organize my Downloads folder cleanly by file type.",
  },
  {
    label: "Sinhala Greeting",
    prompt: "Say hello warmly in English and සිංහල.",
  },
];

const POETIC_MOOD: Record<OrbState | "muted", string> = {
  idle: "Sakura drift over calm water · Ready",
  listening: "Listening across twilight waves...",
  thinking: "Thinking beneath rising stars...",
  speaking: "Speaking · Calm horizon",
  muted: "Voice muted · Silent horizon",
};

const AMBIENT_STORAGE_KEY = "aiko_ambient_intensity";
const SCENE_STORAGE_KEY = "aiko_scene_mode";

function readInitialAmbient(): AmbientIntensity {
  try {
    const saved = window.localStorage.getItem(AMBIENT_STORAGE_KEY);
    if (saved === "full" || saved === "gentle" || saved === "off") return saved;
  } catch {
    // ignore
  }
  return "full";
}

function readInitialScene(): SceneMode {
  try {
    const saved = window.localStorage.getItem(SCENE_STORAGE_KEY);
    if (saved === "auto" || saved === "sunset" || saved === "moonrise")
      return saved;
  } catch {
    // ignore
  }
  return "auto";
}

function formatMsgTime() {
  return new Date().toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function App() {
  const [sessionId] = useState<string>(() =>
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : String(Date.now())
  );

  const [activeTab, setActiveTab] = useState<"assistant" | "settings">(
    "assistant"
  );
  const [ambientIntensity, setAmbientIntensity] = useState<AmbientIntensity>(
    readInitialAmbient
  );
  const [sceneMode, setSceneMode] = useState<SceneMode>(readInitialScene);
  const [scenePhaseLabel, setScenePhaseLabel] = useState("Sunset Twilight");
  const [sceneWarmth, setSceneWarmth] = useState(0.8);

  const [status, setStatus] = useState<StatusResponse>({
    configured: false,
    masked_key: null,
    source: "none",
    has_env_fallback: false,
  });

  const [profile, setProfile] = useState<PersonalizationState>({
    assistant_name: "Aiko",
    persona: "assistant",
    tone: "friendly",
    language: "bilingual",
    custom_prompt: "",
  });
  const [userProfile, setUserProfile] = useState<UserProfileState>({
    enabled: true,
    preferred_name: "",
    role_context: "",
    notes: "",
  });
  const [voiceSettings, setVoiceSettings] = useState<VoiceSettingsState>({
    auto_speak: true,
    tts_voice: "",
    tts_rate: 1.02,
    tts_pitch: 1.05,
    stt_lang: "en-US",
    mic_auto_send: true,
  });

  const [telemetry, setTelemetry] = useState<TelemetryData>({
    cpu_percent: 0,
    ram_percent: 0,
    disk_percent: 0,
    uptime_hours: 0,
    battery: null,
  });

  const [orbState, setOrbState] = useState<OrbState>("idle");
  const [activeToolLabel, setActiveToolLabel] = useState<string | null>(null);
  const [speechPulse, setSpeechPulse] = useState(0);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "boot-msg",
      role: "aiko",
      text: "Ocean twilight console ready. Tap the cosmic orb to speak or type a command below.",
      timestamp: formatMsgTime(),
    },
  ]);

  const [inputValue, setInputValue] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [packagingOpen, setPackagingOpen] = useState(false);

  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [isListening, setIsListening] = useState(false);
  const [micSupported, setMicSupported] = useState(true);

  const [clipText, setClipText] = useState("");
  const [noteText, setNoteText] = useState("");
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [taskText, setTaskText] = useState("");
  const [rightUtilityTab, setRightUtilityTab] = useState<"notes" | "tasks">("notes");
  const [chatSearchOpen, setChatSearchOpen] = useState(false);
  const [chatFilter, setChatFilter] = useState("");

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const sendHandlerRef = useRef<(raw?: string) => void>(() => {});
  const voiceSettingsRef = useRef<VoiceSettingsState>(voiceSettings);
  voiceSettingsRef.current = voiceSettings;

  const handlePhaseChange = useCallback((label: string, warmth: number) => {
    setScenePhaseLabel(label);
    setSceneWarmth(warmth);
  }, []);

  const refreshStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/status");
      if (!res.ok) return;
      const data = (await res.json()) as StatusResponse;
      setStatus(data);
      if (data.personalization) {
        setProfile({
          ...data.personalization,
          custom_prompt: data.personalization.custom_prompt || "",
        });
      }
      if (data.user_profile) {
        setUserProfile(data.user_profile);
      }
      if (data.voice_settings) {
        setVoiceSettings(data.voice_settings);
        setVoiceEnabled(data.voice_settings.auto_speak);
      }
      if (data.configured) {
        setErrorBanner((prev) =>
          prev && prev.includes("API key") ? null : prev
        );
      } else {
        setErrorBanner(
          "No Google AI Studio API key is active. Open Settings to enter your key."
        );
      }
    } catch {
      setErrorBanner("Unable to reach the local Aiko backend.");
    }
  }, []);

  const refreshTelemetry = useCallback(async () => {
    try {
      const res = await fetch("/api/telemetry");
      if (!res.ok) return;
      const data = (await res.json()) as TelemetryData;
      setTelemetry(data);
    } catch {
      // keep previous telemetry cleanly
    }
  }, []);

  const refreshTasks = useCallback(async () => {
    try {
      const res = await fetch("/api/tasks");
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.tasks)) setTasks(data.tasks);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    refreshStatus();
    refreshTelemetry();
    refreshTasks();
    const id = window.setInterval(refreshTelemetry, 5000);
    return () => window.clearInterval(id);
  }, [refreshStatus, refreshTelemetry, refreshTasks]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isSending]);

  function handleAmbientChange(next: AmbientIntensity) {
    setAmbientIntensity(next);
    try {
      window.localStorage.setItem(AMBIENT_STORAGE_KEY, next);
    } catch {
      // ignore
    }
  }

  function cycleAmbientIntensity() {
    const order: AmbientIntensity[] = ["full", "gentle", "off"];
    handleAmbientChange(
      order[(order.indexOf(ambientIntensity) + 1) % order.length]
    );
  }

  function handleSceneModeChange(next: SceneMode) {
    setSceneMode(next);
    try {
      window.localStorage.setItem(SCENE_STORAGE_KEY, next);
    } catch {
      // ignore
    }
  }

  async function savePreferences(payload: {
    personalization?: PersonalizationState;
    user_profile?: UserProfileState;
    voice_settings?: VoiceSettingsState;
  }): Promise<boolean> {
    const nextPersonalization = payload.personalization ?? profile;
    const nextUser = payload.user_profile ?? userProfile;
    const nextVoice = payload.voice_settings ?? voiceSettings;

    setProfile(nextPersonalization);
    setUserProfile(nextUser);
    setVoiceSettings(nextVoice);
    if (payload.voice_settings) {
      setVoiceEnabled(nextVoice.auto_speak);
    }

    try {
      const res = await fetch("/api/personalize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...nextPersonalization,
          user_profile: nextUser,
          voice_settings: nextVoice,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.personalization) setProfile(data.personalization);
        if (data.user_profile) setUserProfile(data.user_profile);
        if (data.voice_settings) setVoiceSettings(data.voice_settings);
        return true;
      }
    } catch {
      setErrorBanner("Failed to save personalization preferences.");
    }
    return false;
  }

  async function resetPersonalizationDefaults() {
    try {
      const res = await fetch("/api/personalize/reset", { method: "POST" });
      if (res.ok) {
        const data = await res.json();
        if (data.personalization) setProfile(data.personalization);
        if (data.user_profile) setUserProfile(data.user_profile);
        if (data.voice_settings) {
          setVoiceSettings(data.voice_settings);
          setVoiceEnabled(data.voice_settings.auto_speak);
        }
      }
    } catch {
      setErrorBanner("Failed to reset preferences.");
    }
  }

  function speakResponse(text: string) {
    if (
      !voiceEnabled ||
      typeof window === "undefined" ||
      !("speechSynthesis" in window)
    ) {
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    const voices = window.speechSynthesis.getVoices();
    const chosen = voiceSettings.tts_voice
      ? voices.find((v) => v.name === voiceSettings.tts_voice)
      : voices.find(
          (v) =>
            v.lang.startsWith("en") &&
            /female|samantha|victoria|zira|aria|jenny|nanami|google us english/i.test(
              v.name
            )
        );
    if (chosen) utter.voice = chosen;
    utter.rate = voiceSettings.tts_rate || 1.02;
    utter.pitch = voiceSettings.tts_pitch || 1.05;
    utter.onstart = () => setOrbState("speaking");
    utter.onboundary = () => setSpeechPulse((n) => n + 1);
    utter.onend = () => setOrbState(isListening ? "listening" : "idle");
    utter.onerror = () => setOrbState(isListening ? "listening" : "idle");
    window.speechSynthesis.speak(utter);
  }

  async function runDirectAction(
    tool: string,
    args: Record<string, unknown>,
    label?: string
  ) {
    setOrbState("thinking");
    setActiveToolLabel(label || tool);
    try {
      const res = await fetch("/api/action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tool, args }),
      });
      const data = await res.json();
      const resultObj = (data.result || {}) as Record<string, unknown>;
      const summary =
        typeof resultObj.detail === "string"
          ? resultObj.detail
          : typeof resultObj.error === "string"
            ? resultObj.error
            : tool === "manage_note" && resultObj.action === "read"
              ? String(resultObj.notes || "No scratchpad notes saved yet.")
              : tool === "clipboard_control" && resultObj.action === "read"
                ? `Clipboard: ${String(resultObj.text || "(empty)")}`
                : `${label || tool} completed.`;

      setMessages((prev) => [
        ...prev,
        {
          id: `${Date.now()}-act`,
          role: "aiko",
          text: summary,
          timestamp: formatMsgTime(),
          toolActions: [
            { name: tool, args, result: resultObj, ok: Boolean(data.ok) },
          ],
        },
      ]);
      refreshTelemetry();
      return data;
    } catch {
      setErrorBanner("Failed to execute local desktop action.");
      return null;
    } finally {
      setActiveToolLabel(null);
      setOrbState(isListening ? "listening" : "idle");
    }
  }

  async function handleSend(rawText?: string) {
    const text = (rawText ?? inputValue).trim();
    if (!text || isSending) return;

    setIsSending(true);
    setOrbState("thinking");
    setActiveToolLabel("Gemini");
    setErrorBanner(null);
    setActiveTab("assistant");

    if (rawText === undefined) {
      setInputValue("");
      if (composerRef.current) composerRef.current.style.height = "auto";
    }

    setMessages((prev) => [
      ...prev,
      {
        id: `${Date.now()}-u`,
        role: "user",
        text,
        timestamp: formatMsgTime(),
      },
    ]);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: sessionId, message: text }),
      });
      const data = await res.json();

      if (!res.ok) {
        const detail = data.detail || "Request failed.";
        const friendly =
          res.status === 400 ||
          res.status === 401 ||
          detail.toLowerCase().includes("api key")
            ? `${detail} Open the Settings tab to update your key.`
            : detail;
        setErrorBanner(friendly);
        setOrbState("idle");
        setMessages((prev) => [
          ...prev,
          {
            id: `${Date.now()}-e`,
            role: "aiko",
            text: friendly,
            timestamp: formatMsgTime(),
          },
        ]);
      } else {
        setOrbState("idle");
        setMessages((prev) => [
          ...prev,
          {
            id: `${Date.now()}-a`,
            role: "aiko",
            text: data.reply,
            timestamp: formatMsgTime(),
            toolActions: data.tool_actions || [],
          },
        ]);
        speakResponse(data.reply);
        if (
          Array.isArray(data.tool_actions) &&
          data.tool_actions.some((a: ToolAction) => a.name === "manage_tasks")
        ) {
          refreshTasks();
        }
      }
    } catch {
      setOrbState("idle");
      setErrorBanner(
        "Connection error while talking to Aiko. Check your Settings or local backend."
      );
    } finally {
      setIsSending(false);
      setActiveToolLabel(null);
      refreshTelemetry();
    }
  }

  sendHandlerRef.current = (raw?: string) => {
    handleSend(raw);
  };

  useEffect(() => {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setMicSupported(false);
      return;
    }

    const rec = new SpeechRec();
    rec.lang = voiceSettingsRef.current.stt_lang || "en-US";
    rec.interimResults = false;
    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || "";
      if (transcript) {
        if (voiceSettingsRef.current.mic_auto_send) {
          sendHandlerRef.current(transcript);
        } else {
          setInputValue(transcript);
          composerRef.current?.focus();
        }
      }
    };
    rec.onend = () => {
      setIsListening(false);
      setOrbState((prev) => (prev === "listening" ? "idle" : prev));
    };
    rec.onerror = () => {
      setIsListening(false);
      setOrbState((prev) => (prev === "listening" ? "idle" : prev));
    };
    recognitionRef.current = rec;

    return () => {
      try {
        rec.stop();
      } catch {
        // ignore
      }
    };
  }, []);

  function handleToggleMic() {
    const rec = recognitionRef.current;
    if (!rec) {
      composerRef.current?.focus();
      return;
    }
    if (isListening) {
      rec.stop();
      setIsListening(false);
      setOrbState("idle");
    } else {
      try {
        rec.lang = voiceSettings.stt_lang || "en-US";
        if ("speechSynthesis" in window) window.speechSynthesis.cancel();
        setIsListening(true);
        setOrbState("listening");
        rec.start();
      } catch {
        setIsListening(false);
        setOrbState("idle");
      }
    }
  }

  function handleToggleVoice() {
    setVoiceEnabled((prev) => {
      const next = !prev;
      if (!next && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
        setOrbState(isListening ? "listening" : "idle");
      }
      return next;
    });
  }

  async function handleClearSession() {
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    setOrbState(isListening ? "listening" : "idle");
    await fetch("/api/chat/reset", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session_id: sessionId }),
    }).catch(() => {});
    setMessages([
      {
        id: `${Date.now()}-reset`,
        role: "aiko",
        text: `${profile.assistant_name} session cleared. Ready for your next prompt.`,
        timestamp: formatMsgTime(),
      },
    ]);
  }

  function handleExportChat(format: "md" | "txt") {
    const lines = messages.map((m) => {
      const speaker =
        m.role === "user"
          ? userProfile.preferred_name || "You"
          : profile.assistant_name;
      return format === "md"
        ? `### ${speaker} (${m.timestamp})\n\n${m.text}\n`
        : `[${m.timestamp}] ${speaker}: ${m.text}`;
    });
    const header =
      format === "md"
        ? `# ${profile.assistant_name} Conversation Export\n\n`
        : `${profile.assistant_name} Conversation Export\n${"=".repeat(36)}\n`;
    const blob = new Blob([header + lines.join("\n")], {
      type: format === "md" ? "text/markdown;charset=utf-8" : "text/plain;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `aiko-chat-${new Date().toISOString().slice(0, 10)}.${format}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  async function handleTaskAction(
    action: "add" | "toggle" | "remove" | "clear_done",
    titleOrId = ""
  ) {
    try {
      const res = await fetch("/api/action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tool: "manage_tasks",
          args: { action, title_or_id: titleOrId },
        }),
      });
      const data = await res.json();
      if (data?.ok && Array.isArray(data.result?.tasks)) {
        setTasks(data.result.tasks);
      }
    } catch {
      // ignore
    }
  }

  async function handleClipboardCopy() {
    const val = clipText.trim();
    if (!val) return;
    try {
      await navigator.clipboard.writeText(val);
    } catch {
      // backend handles fallback
    }
    await runDirectAction(
      "clipboard_control",
      { action: "copy", text: val },
      "Clipboard copy"
    );
  }

  async function handleClipboardRead() {
    try {
      const browserText = await navigator.clipboard.readText();
      if (browserText) {
        setClipText(browserText);
        await runDirectAction(
          "clipboard_control",
          { action: "copy", text: browserText },
          "Clipboard sync"
        );
        return;
      }
    } catch {
      // backend fallback
    }
    const res = await runDirectAction(
      "clipboard_control",
      { action: "read" },
      "Clipboard read"
    );
    if (res?.ok && typeof res.result?.text === "string") {
      setClipText(res.result.text);
    }
  }

  function handleTextareaChange(val: string) {
    setInputValue(val);
    const el = composerRef.current;
    if (el) {
      el.style.height = "auto";
      el.style.height = `${Math.min(el.scrollHeight, 84)}px`;
    }
  }

  const topVisualMood: OrbState | "muted" =
    orbState === "idle" && !voiceEnabled ? "muted" : orbState;

  return (
    <div className="relative text-[#f8fafc]">
      <OceanTwilightBackdrop
        intensity={ambientIntensity}
        sceneMode={sceneMode}
        onPhaseChange={handlePhaseChange}
      />

      <div className="aiko-app-shell">
        {/* Top Bar */}
        <header className="ios-glass aiko-topbar flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-2.5">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h1 className="text-base font-semibold tracking-tight text-[#f8fafc] whitespace-nowrap">
              桜 {profile.assistant_name}
            </h1>
            <span className="font-mono-tabular inline-flex items-center gap-1.5 rounded-[9px] border border-[rgba(255,196,224,0.2)] bg-white/[0.05] px-2 py-0.5 text-[11px] font-medium capitalize text-[#f8fafc]">
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full ${
                  topVisualMood === "speaking"
                    ? "bg-[#ff85b3]"
                    : topVisualMood === "listening"
                      ? "bg-[#38bdf8]"
                      : topVisualMood === "thinking"
                        ? "bg-[#a78bfa]"
                        : topVisualMood === "muted"
                          ? "bg-rose-400"
                          : "bg-[#fde68a]"
                }`}
              />
              <span>{topVisualMood}</span>
            </span>
            <span className="hidden truncate text-xs text-[#cbd5e1] lg:inline">
              {POETIC_MOOD[topVisualMood]}
            </span>
            <button
              type="button"
              onClick={() => setActiveTab("settings")}
              title="Manage API Key in Settings"
              className={`font-mono-tabular inline-flex items-center gap-1 rounded-[9px] border px-2 py-0.5 text-[11px] whitespace-nowrap transition ${
                status.configured
                  ? "border-[rgba(56,189,248,0.35)] bg-[#38bdf8]/10 text-[#38bdf8] hover:border-[#38bdf8]"
                  : "border-rose-400/40 bg-rose-500/12 text-rose-300 hover:border-rose-400"
              }`}
            >
              <KeyRound className="h-3 w-3" />
              <span>
                {status.configured && status.masked_key
                  ? status.masked_key
                  : "Key Missing"}
              </span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {/* Dedicated Assistant vs Settings Tab Switcher */}
            <div
              role="tablist"
              aria-label="Workspace view"
              className="flex items-center gap-1 rounded-[12px] border border-[rgba(255,196,224,0.2)] bg-[#060812]/55 p-0.5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "assistant"}
                onClick={() => setActiveTab("assistant")}
                className={`inline-flex h-7 items-center gap-1.5 rounded-[9px] px-2.5 text-xs font-medium whitespace-nowrap transition ${
                  activeTab === "assistant"
                    ? "bg-gradient-to-r from-[#ff85b3]/25 via-[#a78bfa]/25 to-[#38bdf8]/25 text-[#f8fafc] ring-1 ring-[rgba(56,189,248,0.45)]"
                    : "text-[#94a3b8] hover:text-[#f8fafc]"
                }`}
              >
                <Sparkles className="h-3.5 w-3.5 text-[#ff85b3]" />
                <span>Assistant</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "settings"}
                onClick={() => setActiveTab("settings")}
                className={`inline-flex h-7 items-center gap-1.5 rounded-[9px] px-2.5 text-xs font-medium whitespace-nowrap transition ${
                  activeTab === "settings"
                    ? "bg-gradient-to-r from-[#a78bfa]/25 to-[#38bdf8]/25 text-[#f8fafc] ring-1 ring-[rgba(56,189,248,0.45)]"
                    : "text-[#94a3b8] hover:text-[#f8fafc]"
                }`}
              >
                <Settings className="h-3.5 w-3.5 text-[#38bdf8]" />
                <span>Settings</span>
              </button>
            </div>

            <button
              type="button"
              onClick={cycleAmbientIntensity}
              title="Adjust falling sakura, snow & fireflies"
              className="inline-flex h-8 items-center gap-1.5 rounded-[11px] border border-[rgba(255,196,224,0.22)] bg-white/[0.05] px-2.5 text-xs font-medium text-[#cbd5e1] whitespace-nowrap transition hover:border-[rgba(56,189,248,0.52)] hover:text-[#f8fafc]"
            >
              <Snowflake className="h-3.5 w-3.5 text-[#38bdf8]" />
              <span className="capitalize">{ambientIntensity}</span>
            </button>

            <button
              type="button"
              onClick={handleToggleVoice}
              aria-pressed={voiceEnabled}
              className={`inline-flex h-8 items-center gap-1.5 rounded-[11px] border px-2.5 text-xs font-medium whitespace-nowrap transition ${
                voiceEnabled
                  ? "border-[rgba(56,189,248,0.52)] bg-[#38bdf8]/15 text-[#38bdf8]"
                  : "border-rose-400/45 bg-rose-500/15 text-rose-200 hover:text-[#f8fafc]"
              }`}
            >
              {voiceEnabled ? (
                <Volume2 className="h-3.5 w-3.5" />
              ) : (
                <VolumeX className="h-3.5 w-3.5" />
              )}
              <span>{voiceEnabled ? "Voice On" : "Muted"}</span>
            </button>

            <button
              type="button"
              onClick={() => setPackagingOpen(true)}
              className="inline-flex h-8 items-center gap-1.5 rounded-[11px] border border-[rgba(255,196,224,0.22)] bg-white/[0.05] px-2.5 text-xs font-medium text-[#cbd5e1] whitespace-nowrap transition hover:border-[rgba(56,189,248,0.52)] hover:text-[#f8fafc]"
            >
              <Package className="h-3.5 w-3.5 text-[#a78bfa]" />
              <span>.exe</span>
            </button>
          </div>
        </header>

        {errorBanner && activeTab === "assistant" && (
          <div
            role="alert"
            className="ios-glass flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-[14px] border-rose-400/35 bg-rose-500/12 px-3.5 py-2 text-xs text-[#f8fafc]"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="h-3.5 w-3.5 shrink-0 text-rose-400" />
              <span>{errorBanner}</span>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab("settings")}
              className="rounded-[10px] border border-[rgba(56,189,248,0.52)] bg-[#38bdf8]/18 px-2.5 py-1 text-xs font-medium text-[#f8fafc] transition hover:bg-[#38bdf8]/28"
            >
              Open Settings
            </button>
          </div>
        )}

        {activeTab === "assistant" ? (
          /* Clean Single-Screen Assistant Dashboard */
          <main className="aiko-dash-grid">
            {/* LEFT FROSTED GLASS CARD: Telemetry & Desktop Actions */}
            <aside className="ios-glass aiko-scroll aiko-sidebar aiko-left-col rounded-[22px] p-3.5">
              <div className="shrink-0">
                <div className="mb-1.5 flex items-center justify-between">
                  <h2 className="text-xs font-semibold text-[#f8fafc]">
                    System Telemetry
                  </h2>
                  <button
                    type="button"
                    onClick={refreshTelemetry}
                    aria-label="Refresh system telemetry"
                    className="inline-flex items-center gap-1 text-[11px] text-[#94a3b8] hover:text-[#f8fafc]"
                  >
                    <RefreshCw className="h-3 w-3" />
                    <span>Sync</span>
                  </button>
                </div>
                <div className="font-mono-tabular flex items-center justify-between rounded-[11px] border border-[rgba(255,196,224,0.14)] bg-[#060812]/50 px-2.5 py-2 text-[11.5px] text-[#cbd5e1]">
                  <span>CPU {telemetry.cpu_percent}%</span>
                  <span aria-hidden="true" className="text-[#94a3b8]">
                    ·
                  </span>
                  <span>RAM {telemetry.ram_percent}%</span>
                  <span aria-hidden="true" className="text-[#94a3b8]">
                    ·
                  </span>
                  <span>
                    {telemetry.battery
                      ? `Bat ${telemetry.battery.percent}%`
                      : `Disk ${telemetry.disk_percent}%`}
                  </span>
                </div>
              </div>

              <div className="shrink-0 border-t border-white/10 pt-2.5">
                <h2 className="mb-2 text-xs font-semibold text-[#f8fafc]">
                  Desktop Actions
                </h2>
                <div className="grid grid-cols-2 gap-1.5">
                  {[
                    {
                      label: "Browser",
                      icon: Monitor,
                      tool: "open_application",
                      args: { app_name: "browser" },
                    },
                    {
                      label: "VS Code",
                      icon: Code2,
                      tool: "open_application",
                      args: { app_name: "vscode" },
                    },
                    {
                      label: "Terminal",
                      icon: Terminal,
                      tool: "open_application",
                      args: { app_name: "terminal" },
                    },
                    {
                      label: "Explorer",
                      icon: FolderOpen,
                      tool: "open_application",
                      args: { app_name: "explorer" },
                    },
                    {
                      label: "Notepad",
                      icon: FileText,
                      tool: "open_application",
                      args: { app_name: "notepad" },
                    },
                    {
                      label: "Calculator",
                      icon: Calculator,
                      tool: "open_application",
                      args: { app_name: "calculator" },
                    },
                    {
                      label: "Screenshot",
                      icon: Camera,
                      tool: "system_action",
                      args: { action: "screenshot" },
                    },
                    {
                      label: "Lock PC",
                      icon: Lock,
                      tool: "system_action",
                      args: { action: "lock_screen" },
                    },
                  ].map((btn) => {
                    const Icon = btn.icon;
                    return (
                      <button
                        key={btn.label}
                        type="button"
                        onClick={() =>
                          runDirectAction(btn.tool, btn.args, btn.label)
                        }
                        className="flex h-8 items-center gap-1.5 rounded-[10px] border border-[rgba(255,196,224,0.16)] bg-white/[0.04] px-2 text-[11.5px] text-[#cbd5e1] transition hover:border-[rgba(56,189,248,0.52)] hover:text-[#f8fafc]"
                      >
                        <Icon className="h-3 w-3 shrink-0 text-[#38bdf8]" />
                        <span className="truncate">{btn.label}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="mt-1.5 grid grid-cols-3 gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      runDirectAction(
                        "system_action",
                        { action: "volume_up" },
                        "Vol +"
                      )
                    }
                    className="flex h-7 items-center justify-center gap-1 rounded-[10px] border border-[rgba(255,196,224,0.16)] bg-white/[0.04] text-[11px] text-[#cbd5e1] hover:border-[rgba(56,189,248,0.52)]"
                  >
                    <Volume2 className="h-3 w-3 text-[#ff85b3]" />
                    <span>+</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      runDirectAction(
                        "system_action",
                        { action: "volume_down" },
                        "Vol -"
                      )
                    }
                    className="flex h-7 items-center justify-center gap-1 rounded-[10px] border border-[rgba(255,196,224,0.16)] bg-white/[0.04] text-[11px] text-[#cbd5e1] hover:border-[rgba(56,189,248,0.52)]"
                  >
                    <Volume1 className="h-3 w-3 text-[#a78bfa]" />
                    <span>-</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      runDirectAction(
                        "system_action",
                        { action: "volume_mute" },
                        "Mute"
                      )
                    }
                    className="flex h-7 items-center justify-center gap-1 rounded-[10px] border border-[rgba(255,196,224,0.16)] bg-white/[0.04] text-[11px] text-[#cbd5e1] hover:border-[rgba(56,189,248,0.52)]"
                  >
                    <VolumeX className="h-3 w-3 text-[#94a3b8]" />
                    <span>Mute</span>
                  </button>
                </div>
              </div>

              <div className="shrink-0 border-t border-white/10 pt-2.5 text-[11px] text-[#94a3b8]">
                <span className="capitalize">Persona: {profile.persona}</span> ·{" "}
                <span className="capitalize">{profile.tone}</span>
              </div>
            </aside>

            {/* CENTER STAGE: Universal Cosmic Orb + Conversation + Command Bar */}
            <section className="ios-glass aiko-center-stage aiko-center-col rounded-[24px] p-3.5 sm:p-4">
              <div className="shrink-0">
                <UniversalOrb
                  state={orbState}
                  muted={!voiceEnabled}
                  speechPulse={speechPulse}
                  micSupported={micSupported}
                  activeToolLabel={activeToolLabel}
                  onActivate={handleToggleMic}
                />
              </div>

              <div className="aiko-stream-card rounded-[16px] border border-[rgba(255,196,224,0.16)] bg-[#060812]/48 p-3">
                <div className="mb-2 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-1.5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium text-[#cbd5e1]">
                      Conversation
                    </span>
                    {chatSearchOpen && (
                      <div className="flex items-center gap-1 rounded-[8px] border border-[rgba(56,189,248,0.4)] bg-[#060812]/70 px-2 py-0.5">
                        <input
                          type="text"
                          value={chatFilter}
                          onChange={(e) => setChatFilter(e.target.value)}
                          placeholder="Filter messages..."
                          aria-label="Filter conversation messages"
                          className="w-28 bg-transparent text-[11px] text-[#f8fafc] placeholder:text-[#94a3b8] focus:outline-none sm:w-36"
                        />
                        {chatFilter && (
                          <button
                            type="button"
                            onClick={() => setChatFilter("")}
                            aria-label="Clear filter"
                            className="text-[#94a3b8] hover:text-[#f8fafc]"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setChatSearchOpen((v) => !v);
                        if (chatSearchOpen) setChatFilter("");
                      }}
                      title="Search conversation"
                      aria-label="Toggle conversation search"
                      className={`inline-flex items-center gap-1 rounded-[9px] border px-2 py-0.5 text-[11px] transition ${
                        chatSearchOpen
                          ? "border-[rgba(56,189,248,0.52)] bg-[#38bdf8]/15 text-[#38bdf8]"
                          : "border-white/10 bg-white/[0.04] text-[#cbd5e1] hover:border-[rgba(56,189,248,0.52)] hover:text-[#f8fafc]"
                      }`}
                    >
                      <Search className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportChat("md")}
                      title="Export chat as Markdown (.md)"
                      className="inline-flex items-center gap-1 rounded-[9px] border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[11px] text-[#cbd5e1] transition hover:border-[rgba(56,189,248,0.52)] hover:text-[#f8fafc]"
                    >
                      <Download className="h-3 w-3" />
                      <span>.md</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportChat("txt")}
                      title="Export chat as Text (.txt)"
                      className="inline-flex items-center rounded-[9px] border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[11px] text-[#cbd5e1] transition hover:border-[rgba(56,189,248,0.52)] hover:text-[#f8fafc]"
                    >
                      <span>.txt</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleClearSession}
                      className="inline-flex items-center gap-1 rounded-[9px] border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[11px] text-[#cbd5e1] transition hover:border-[rgba(56,189,248,0.52)] hover:text-[#f8fafc]"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Reset</span>
                    </button>
                  </div>
                </div>

                <div
                  aria-live="polite"
                  className="aiko-scroll flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-1"
                >
                  {messages
                    .filter((msg) => {
                      const q = chatFilter.trim().toLowerCase();
                      return !q || msg.text.toLowerCase().includes(q);
                    })
                    .map((msg) => (
                    <div
                      key={msg.id}
                      className={`flex max-w-[92%] flex-col gap-1 ${
                        msg.role === "user"
                          ? "self-end items-end"
                          : "self-start items-start"
                      }`}
                    >
                      <div className="font-mono-tabular flex items-center gap-1.5 text-[10.5px] text-[#94a3b8]">
                        <span>
                          {msg.role === "user"
                            ? userProfile.preferred_name || "You"
                            : profile.assistant_name}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{msg.timestamp}</span>
                      </div>

                      {msg.role === "aiko" &&
                        msg.toolActions &&
                        msg.toolActions.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {msg.toolActions.map((act, idx) => {
                              const url =
                                act.name === "open_url" &&
                                typeof act.result?.url === "string"
                                  ? act.result.url
                                  : null;
                              return (
                                <span
                                  key={`${msg.id}-act-${idx}`}
                                  className={`font-mono-tabular inline-flex items-center gap-1 text-[10.5px] ${
                                    act.ok ? "text-[#38bdf8]" : "text-rose-300"
                                  }`}
                                >
                                  <Wrench className="h-2.5 w-2.5" />
                                  <span>
                                    {act.ok ? "Action:" : "Failed:"} {act.name}
                                  </span>
                                  {url && (
                                    <a
                                      href={url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="ml-1 inline-flex items-center gap-0.5 text-[#ff85b3] underline"
                                    >
                                      <span>Open</span>
                                      <ExternalLink className="h-2.5 w-2.5" />
                                    </a>
                                  )}
                                </span>
                              );
                            })}
                          </div>
                        )}

                      <div
                        className={`rounded-[14px] px-3 py-2 text-[13px] leading-relaxed whitespace-pre-wrap break-words ${
                          msg.role === "user"
                            ? "rounded-br-sm border border-[rgba(56,189,248,0.4)] bg-[#38bdf8]/16 text-[#f8fafc]"
                            : "rounded-bl-sm border border-[rgba(255,196,224,0.22)] bg-[rgba(24,30,52,0.68)] text-[#f8fafc]"
                        }`}
                      >
                        {msg.text}
                      </div>
                    </div>
                  ))}

                  {isSending && (
                    <div className="self-start rounded-[14px] border border-[rgba(167,139,250,0.4)] bg-[#a78bfa]/12 px-3 py-1.5 text-xs text-[#cbd5e1]">
                      {profile.assistant_name} is thinking...
                    </div>
                  )}
                  <div ref={chatEndRef} />
                </div>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSend();
                }}
                className="ios-glass-strong aiko-composer-bar flex items-end gap-2 rounded-[15px] p-1.5 focus-within:border-[rgba(56,189,248,0.52)]"
              >
                <textarea
                  ref={composerRef}
                  rows={1}
                  value={inputValue}
                  onChange={(e) => handleTextareaChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      handleSend();
                    }
                  }}
                  placeholder={`Ask ${profile.assistant_name} in English or සිංහල...`}
                  aria-label="Command input"
                  className="max-h-20 min-h-[36px] flex-1 resize-none bg-transparent px-2.5 py-1.5 text-sm text-[#f8fafc] placeholder:text-[#94a3b8] focus:outline-none"
                />
                <button
                  type="button"
                  disabled={!micSupported}
                  onClick={handleToggleMic}
                  aria-label="Toggle microphone input"
                  className={`grid h-9 w-9 shrink-0 place-items-center rounded-[11px] border transition disabled:opacity-40 ${
                    isListening
                      ? "border-[#38bdf8] bg-[#38bdf8]/20 text-[#38bdf8]"
                      : "border-[rgba(255,196,224,0.22)] bg-white/[0.05] text-[#cbd5e1] hover:border-[#ff85b3] hover:text-[#f8fafc]"
                  }`}
                >
                  {isListening ? (
                    <MicOff className="h-4 w-4" />
                  ) : (
                    <Mic className="h-4 w-4" />
                  )}
                </button>
                <button
                  type="submit"
                  disabled={isSending || !inputValue.trim()}
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[11px] border border-[rgba(56,189,248,0.52)] bg-gradient-to-r from-[#ff85b3]/30 via-[#a78bfa]/30 to-[#38bdf8]/35 px-3.5 text-xs font-semibold text-[#f8fafc] transition hover:border-[#38bdf8] disabled:opacity-45"
                >
                  <span>Send</span>
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
            </section>

            {/* RIGHT FROSTED GLASS CARD: Scene Mode, Quick Prompts & Notes/Clipboard */}
            <aside className="ios-glass aiko-scroll aiko-sidebar aiko-right-col rounded-[22px] p-3.5">
              <div className="shrink-0">
                <div className="mb-2 flex items-center justify-between">
                  <h2 className="text-xs font-semibold text-[#f8fafc]">
                    Sky &amp; Horizon
                  </h2>
                  <span className="font-mono-tabular inline-flex items-center gap-1.5 text-[11px] text-[#cbd5e1]">
                    {sceneWarmth > 0.45 ? (
                      <Sun className="h-3 w-3 text-[#fde68a]" />
                    ) : (
                      <Moon className="h-3 w-3 text-[#38bdf8]" />
                    )}
                    <span>{scenePhaseLabel}</span>
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      { id: "auto", label: "Auto Cycle" },
                      { id: "sunset", label: "Sunset" },
                      { id: "moonrise", label: "Moonrise" },
                    ] as const
                  ).map((mode) => {
                    const active = sceneMode === mode.id;
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => handleSceneModeChange(mode.id)}
                        className={`rounded-[10px] border py-1.5 text-[11px] font-medium transition ${
                          active
                            ? "border-[rgba(56,189,248,0.52)] bg-gradient-to-r from-[#fde68a]/18 via-[#ff85b3]/15 to-[#38bdf8]/20 text-[#f8fafc]"
                            : "border-[rgba(255,196,224,0.14)] bg-white/[0.03] text-[#94a3b8] hover:text-[#f8fafc]"
                        }`}
                      >
                        {mode.label}
                      </button>
                    );
                  })}
                </div>

                <div className="mt-3 border-t border-white/10 pt-2.5">
                  <h2 className="mb-2 text-xs font-semibold text-[#f8fafc]">
                    Quick Prompts
                  </h2>
                  <div className="grid grid-cols-2 gap-1.5">
                    {QUICK_PROMPTS.map((item) => (
                      <button
                        key={item.label}
                        type="button"
                        onClick={() => handleSend(item.prompt)}
                        className="truncate rounded-[11px] border border-[rgba(255,196,224,0.16)] bg-white/[0.04] px-2.5 py-2 text-left text-[11.5px] font-medium text-[#cbd5e1] transition hover:border-[rgba(56,189,248,0.52)] hover:bg-[#38bdf8]/12 hover:text-[#f8fafc]"
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="shrink-0 space-y-2 border-t border-white/10 pt-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-xs font-semibold text-[#f8fafc]">
                    {rightUtilityTab === "notes"
                      ? "Notes & Clipboard"
                      : `Daily Tasks (${tasks.filter((t) => !t.done).length})`}
                  </h2>
                  <div className="flex items-center gap-1 rounded-[9px] border border-white/10 bg-[#060812]/55 p-0.5">
                    <button
                      type="button"
                      onClick={() => setRightUtilityTab("notes")}
                      className={`rounded-[7px] px-2 py-0.5 text-[10.5px] font-medium transition ${
                        rightUtilityTab === "notes"
                          ? "bg-[#38bdf8]/20 text-[#f8fafc]"
                          : "text-[#94a3b8] hover:text-[#f8fafc]"
                      }`}
                    >
                      Notes
                    </button>
                    <button
                      type="button"
                      onClick={() => setRightUtilityTab("tasks")}
                      className={`rounded-[7px] px-2 py-0.5 text-[10.5px] font-medium transition ${
                        rightUtilityTab === "tasks"
                          ? "bg-[#ff85b3]/20 text-[#f8fafc]"
                          : "text-[#94a3b8] hover:text-[#f8fafc]"
                      }`}
                    >
                      Tasks
                    </button>
                  </div>
                </div>

                {rightUtilityTab === "notes" ? (
                  <>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={noteText}
                        onChange={(e) => setNoteText(e.target.value)}
                        placeholder="Quick note..."
                        aria-label="Quick scratchpad note"
                        className="h-8 min-w-0 flex-1 rounded-[10px] border border-[rgba(255,196,224,0.16)] bg-[#060812]/60 px-2.5 text-xs text-[#f8fafc] placeholder:text-[#94a3b8] focus:border-[#38bdf8] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (noteText.trim()) {
                            runDirectAction(
                              "manage_note",
                              { action: "save", content: noteText.trim() },
                              "Save Note"
                            );
                            setNoteText("");
                          }
                        }}
                        className="inline-flex h-8 items-center gap-1 rounded-[10px] border border-[rgba(255,196,224,0.16)] bg-white/[0.06] px-2 text-xs text-[#cbd5e1] hover:border-[#ff85b3]"
                      >
                        <NotebookPen className="h-3 w-3 text-[#ff85b3]" />
                        <span>Save</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          runDirectAction(
                            "manage_note",
                            { action: "read" },
                            "Read Notes"
                          )
                        }
                        className="h-8 rounded-[10px] border border-[rgba(255,196,224,0.16)] bg-white/[0.06] px-2 text-xs text-[#cbd5e1] hover:border-[#38bdf8]"
                      >
                        Read
                      </button>
                    </div>

                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={clipText}
                        onChange={(e) => setClipText(e.target.value)}
                        placeholder="Clipboard text..."
                        aria-label="Clipboard text"
                        className="h-8 min-w-0 flex-1 rounded-[10px] border border-[rgba(255,196,224,0.16)] bg-[#060812]/60 px-2.5 text-xs text-[#f8fafc] placeholder:text-[#94a3b8] focus:border-[#38bdf8] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={handleClipboardCopy}
                        className="inline-flex h-8 items-center gap-1 rounded-[10px] border border-[rgba(255,196,224,0.16)] bg-white/[0.06] px-2 text-xs text-[#cbd5e1] hover:border-[#38bdf8]"
                      >
                        <ClipboardCopy className="h-3 w-3 text-[#38bdf8]" />
                        <span>Copy</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleClipboardRead}
                        className="h-8 rounded-[10px] border border-[rgba(255,196,224,0.16)] bg-white/[0.06] px-2 text-xs text-[#cbd5e1] hover:border-[#38bdf8]"
                      >
                        Read
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="space-y-1.5">
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={taskText}
                        onChange={(e) => setTaskText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && taskText.trim()) {
                            e.preventDefault();
                            handleTaskAction("add", taskText.trim());
                            setTaskText("");
                          }
                        }}
                        placeholder="Add daily task..."
                        aria-label="Add daily task"
                        className="h-8 min-w-0 flex-1 rounded-[10px] border border-[rgba(255,196,224,0.16)] bg-[#060812]/60 px-2.5 text-xs text-[#f8fafc] placeholder:text-[#94a3b8] focus:border-[#38bdf8] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (taskText.trim()) {
                            handleTaskAction("add", taskText.trim());
                            setTaskText("");
                          }
                        }}
                        aria-label="Add task"
                        className="inline-flex h-8 items-center gap-1 rounded-[10px] border border-[rgba(255,196,224,0.16)] bg-white/[0.06] px-2.5 text-xs text-[#cbd5e1] hover:border-[#ff85b3]"
                      >
                        <Plus className="h-3 w-3 text-[#ff85b3]" />
                        <span>Add</span>
                      </button>
                    </div>
                    <div className="aiko-scroll max-h-24 space-y-1 overflow-y-auto pr-0.5">
                      {tasks.length === 0 ? (
                        <p className="py-1 text-[11px] text-[#94a3b8]">
                          No tasks yet. Add above or ask Aiko.
                        </p>
                      ) : (
                        tasks.map((t) => (
                          <div
                            key={t.id}
                            className="flex items-center justify-between gap-1.5 rounded-[9px] border border-white/10 bg-[#060812]/45 px-2 py-1 text-[11.5px]"
                          >
                            <button
                              type="button"
                              onClick={() => handleTaskAction("toggle", t.id)}
                              className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                            >
                              {t.done ? (
                                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                              ) : (
                                <Circle className="h-3.5 w-3.5 shrink-0 text-[#94a3b8]" />
                              )}
                              <span
                                className={`truncate ${
                                  t.done
                                    ? "text-[#94a3b8] line-through"
                                    : "text-[#f8fafc]"
                                }`}
                              >
                                {t.title}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleTaskAction("remove", t.id)}
                              aria-label={`Remove ${t.title}`}
                              className="text-[#94a3b8] hover:text-rose-300"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}

                <p className="font-mono-tabular border-t border-white/10 pt-2 text-[11px] text-[#94a3b8]">
                  Uptime {telemetry.uptime_hours}h · Local desktop bridge active
                </p>
              </div>
            </aside>
          </main>
        ) : (
          /* Dedicated Settings Tab (z-index: 40) */
          <SettingsTab
            configured={status.configured}
            maskedKey={status.masked_key}
            source={status.source}
            hasEnvFallback={status.has_env_fallback}
            profile={profile}
            userProfile={userProfile}
            voiceSettings={voiceSettings}
            ambientIntensity={ambientIntensity}
            sceneMode={sceneMode}
            onUpdated={refreshStatus}
            onSavePreferences={savePreferences}
            onResetDefaults={resetPersonalizationDefaults}
            onChangeAmbient={handleAmbientChange}
            onChangeSceneMode={handleSceneModeChange}
          />
        )}
      </div>

      <PackagingModal
        open={packagingOpen}
        onClose={() => setPackagingOpen(false)}
      />
    </div>
  );
}
