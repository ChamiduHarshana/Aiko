import { useEffect, useState } from "react";
import {
  Check,
  Eye,
  EyeOff,
  KeyRound,
  RotateCcw,
  Snowflake,
  Sparkles,
  Trash2,
  UserCheck,
  Volume2,
} from "lucide-react";
import type {
  PersonalizationState,
  UserProfileState,
  VoiceSettingsState,
} from "./ApiKeyModal";
import type {
  AmbientIntensity,
  SceneMode,
} from "./OceanTwilightBackdrop";

interface SettingsTabProps {
  configured: boolean;
  maskedKey: string | null;
  source: "config" | "env" | "none";
  hasEnvFallback: boolean;
  profile: PersonalizationState;
  userProfile: UserProfileState;
  voiceSettings: VoiceSettingsState;
  ambientIntensity: AmbientIntensity;
  sceneMode: SceneMode;
  onUpdated: () => Promise<void>;
  onSavePreferences: (payload: {
    personalization?: PersonalizationState;
    user_profile?: UserProfileState;
    voice_settings?: VoiceSettingsState;
  }) => Promise<boolean>;
  onResetDefaults: () => Promise<void>;
  onChangeAmbient: (next: AmbientIntensity) => void;
  onChangeSceneMode: (next: SceneMode) => void;
}

const PERSONA_OPTIONS: Array<{
  id: PersonalizationState["persona"];
  title: string;
  subtitle: string;
}> = [
  {
    id: "assistant",
    title: "Aiko Friendly",
    subtitle: "Warm, natural anime-inspired guide",
  },
  {
    id: "coder",
    title: "Sharp Tech Lead",
    subtitle: "Code, architecture & terminal help",
  },
  {
    id: "executive",
    title: "Calm Focus",
    subtitle: "Priorities, notes & clean workflow",
  },
  {
    id: "analyst",
    title: "Analytical",
    subtitle: "Diagnostics, telemetry & precision",
  },
];

const TONE_OPTIONS: Array<{
  id: PersonalizationState["tone"];
  title: string;
}> = [
  { id: "friendly", title: "Friendly" },
  { id: "sharp", title: "Sharp" },
  { id: "analytical", title: "Analytical" },
];

export function SettingsTab({
  configured,
  maskedKey,
  source,
  hasEnvFallback,
  profile,
  userProfile,
  voiceSettings,
  ambientIntensity,
  sceneMode,
  onUpdated,
  onSavePreferences,
  onResetDefaults,
  onChangeAmbient,
  onChangeSceneMode,
}: SettingsTabProps) {
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [keySaving, setKeySaving] = useState(false);
  const [keyStatus, setKeyStatus] = useState<{
    type: "idle" | "ok" | "err";
    text: string;
  }>({ type: "idle", text: "" });

  const [draftProfile, setDraftProfile] =
    useState<PersonalizationState>(profile);
  const [draftUser, setDraftUser] = useState<UserProfileState>(userProfile);
  const [draftVoice, setDraftVoice] =
    useState<VoiceSettingsState>(voiceSettings);
  const [prefSaving, setPrefSaving] = useState(false);
  const [prefMsg, setPrefMsg] = useState<string | null>(null);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);

  useEffect(() => {
    setDraftProfile(profile);
    setDraftUser(userProfile);
    setDraftVoice(voiceSettings);
  }, [profile, userProfile, voiceSettings]);

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const loadVoices = () =>
      setVoices(window.speechSynthesis.getVoices() || []);
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
  }, []);

  async function handleSaveKey() {
    const trimmed = apiKeyInput.trim();
    if (!trimmed) {
      setKeyStatus({
        type: "err",
        text: "Please enter a Google AI Studio API key.",
      });
      return;
    }
    setKeySaving(true);
    setKeyStatus({ type: "idle", text: "Validating and saving key..." });
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ api_key: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        setKeyStatus({
          type: "err",
          text: data.detail || "Could not validate API key.",
        });
      } else {
        setApiKeyInput("");
        setKeyStatus({
          type: "ok",
          text: data.warning || "API key saved locally and active immediately.",
        });
        await onUpdated();
      }
    } catch {
      setKeyStatus({
        type: "err",
        text: "Failed to reach local backend.",
      });
    } finally {
      setKeySaving(false);
    }
  }

  async function handleRemoveKey() {
    setKeySaving(true);
    try {
      await fetch("/api/settings", { method: "DELETE" });
      await onUpdated();
      setKeyStatus({ type: "idle", text: "Active API key removed." });
    } catch {
      setKeyStatus({ type: "err", text: "Could not remove API key." });
    } finally {
      setKeySaving(false);
    }
  }

  async function handleTestConnection() {
    setKeySaving(true);
    setKeyStatus({ type: "idle", text: "Testing Google AI Studio connection..." });
    try {
      const res = await fetch("/api/settings/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ api_key: apiKeyInput.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setKeyStatus({
          type: "err",
          text: data.detail || "Connection test failed.",
        });
      } else {
        setKeyStatus({
          type: "ok",
          text: `Connected (${data.model}, ${data.latency_ms} ms).`,
        });
      }
    } catch {
      setKeyStatus({
        type: "err",
        text: "Could not reach local backend for connection test.",
      });
    } finally {
      setKeySaving(false);
    }
  }

  async function handleRestoreWorkspaceKey() {
    setKeySaving(true);
    try {
      const res = await fetch("/api/settings/restore-env", { method: "POST" });
      if (res.ok) {
        await onUpdated();
        setKeyStatus({
          type: "ok",
          text: "Restored workspace environment API key.",
        });
      }
    } catch {
      setKeyStatus({ type: "err", text: "Could not restore workspace key." });
    } finally {
      setKeySaving(false);
    }
  }

  async function handleSaveAllPreferences() {
    setPrefSaving(true);
    const ok = await onSavePreferences({
      personalization: {
        ...draftProfile,
        assistant_name: draftProfile.assistant_name.trim() || "Aiko",
        custom_prompt: draftProfile.custom_prompt.trim(),
      },
      user_profile: draftUser,
      voice_settings: draftVoice,
    });
    setPrefSaving(false);
    setPrefMsg(ok ? "All settings saved and active immediately." : "Failed to save settings.");
    window.setTimeout(() => setPrefMsg(null), 2600);
  }

  function handleTestVoice() {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(
      `Hello${draftUser.preferred_name ? `, ${draftUser.preferred_name}` : ""}. I am ${draftProfile.assistant_name.trim() || "Aiko"}, ready by the ocean twilight.`
    );
    const chosen = voices.find((v) => v.name === draftVoice.tts_voice);
    if (chosen) u.voice = chosen;
    u.rate = draftVoice.tts_rate;
    u.pitch = draftVoice.tts_pitch;
    window.speechSynthesis.speak(u);
  }

  return (
    <section
      aria-label="Aiko Settings"
      className="aiko-settings-tab aiko-scroll pb-2"
    >
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {/* 1. API Key & Connection */}
        <div className="ios-glass rounded-[22px] p-4 sm:p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="grid h-8 w-8 place-items-center rounded-[10px] border border-[rgba(255,133,179,0.35)] bg-[#ff85b3]/15 text-[#ff85b3]">
                <KeyRound className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-[#f8fafc]">
                  Google AI Studio API Key
                </h2>
                <p className="font-mono-tabular text-[11px] text-[#94a3b8]">
                  {configured && maskedKey
                    ? `Active: ${maskedKey} (${source === "config" ? "aiko_config.json" : "workspace"})`
                    : "Status: Missing"}
                </p>
              </div>
            </div>
          </div>

          <p className="mb-3 text-xs leading-relaxed text-[#cbd5e1]">
            Enter, update, or clear your Google AI Studio Gemini API key. Saved locally in{" "}
            <span className="font-mono-tabular text-[#f8fafc]">aiko_config.json</span>{" "}
            and applied immediately without restarting.
          </p>

          <div className="mb-2.5 flex items-center gap-2">
            <input
              type={showKey ? "text" : "password"}
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleSaveKey();
                }
              }}
              placeholder="AIza..."
              autoComplete="off"
              spellCheck={false}
              aria-label="Google AI Studio API Key"
              className="font-mono-tabular h-9 min-w-0 flex-1 rounded-[11px] border border-[rgba(255,196,224,0.2)] bg-[#060812]/70 px-3 text-xs text-[#f8fafc] placeholder:text-[#94a3b8] focus:border-[#38bdf8] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowKey((prev) => !prev)}
              className="inline-flex h-9 items-center gap-1.5 rounded-[11px] border border-[rgba(255,196,224,0.2)] bg-white/[0.06] px-3 text-xs text-[#cbd5e1] hover:border-[#38bdf8]"
            >
              {showKey ? (
                <EyeOff className="h-3.5 w-3.5" />
              ) : (
                <Eye className="h-3.5 w-3.5" />
              )}
              <span>{showKey ? "Hide" : "Show"}</span>
            </button>
          </div>

          <div className="mb-3 min-h-[18px] text-xs">
            {keyStatus.text && (
              <span
                className={
                  keyStatus.type === "err"
                    ? "text-rose-400"
                    : keyStatus.type === "ok"
                      ? "text-emerald-400"
                      : "text-[#94a3b8]"
                }
              >
                {keyStatus.text}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={keySaving || !configured}
                onClick={handleRemoveKey}
                className="inline-flex h-8 items-center gap-1.5 rounded-[10px] border border-rose-400/35 bg-rose-500/12 px-3 text-xs text-rose-300 hover:border-rose-400 disabled:opacity-40"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear Key</span>
              </button>
              {hasEnvFallback && source !== "env" && (
                <button
                  type="button"
                  disabled={keySaving}
                  onClick={handleRestoreWorkspaceKey}
                  className="inline-flex h-8 items-center rounded-[10px] border border-[rgba(255,196,224,0.2)] bg-white/[0.06] px-3 text-xs text-[#cbd5e1] hover:border-[#38bdf8]"
                >
                  Use Workspace Key
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={keySaving || (!configured && !apiKeyInput.trim())}
                onClick={handleTestConnection}
                className="inline-flex h-8 items-center rounded-[10px] border border-[rgba(255,196,224,0.2)] bg-white/[0.06] px-3 text-xs text-[#cbd5e1] hover:border-[#38bdf8] disabled:opacity-40"
              >
                Test Connection
              </button>
              <button
                type="button"
                disabled={keySaving}
                onClick={handleSaveKey}
                className="inline-flex h-8 items-center rounded-[10px] border border-[rgba(56,189,248,0.52)] bg-gradient-to-r from-[#ff85b3]/30 via-[#a78bfa]/30 to-[#38bdf8]/35 px-4 text-xs font-semibold text-[#f8fafc] hover:border-[#38bdf8]"
              >
                {keySaving ? "Saving..." : "Save API Key"}
              </button>
            </div>
          </div>
        </div>

        {/* 2. Display & Ambience */}
        <div className="ios-glass rounded-[22px] p-4 sm:p-5">
          <div className="mb-3 flex items-center gap-2.5">
            <div className="grid h-8 w-8 place-items-center rounded-[10px] border border-[rgba(56,189,248,0.35)] bg-[#38bdf8]/15 text-[#38bdf8]">
              <Snowflake className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[#f8fafc]">
                Display &amp; Ambience
              </h2>
              <p className="text-[11px] text-[#94a3b8]">
                Tune ocean sunset-to-moonrise cycle &amp; particle load
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <span className="mb-1.5 block text-xs text-[#cbd5e1]">
                Sakura, Snow &amp; Fireflies Intensity
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {(["full", "gentle", "off"] as const).map((level) => (
                  <button
                    key={level}
                    type="button"
                    onClick={() => onChangeAmbient(level)}
                    className={`h-8 rounded-[10px] border text-xs font-medium capitalize transition ${
                      ambientIntensity === level
                        ? "border-[rgba(56,189,248,0.52)] bg-[#38bdf8]/20 text-[#f8fafc]"
                        : "border-[rgba(255,196,224,0.16)] bg-white/[0.04] text-[#94a3b8] hover:text-[#f8fafc]"
                    }`}
                  >
                    {level}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="mb-1.5 block text-xs text-[#cbd5e1]">
                Ocean Sunset-to-Moonrise Cycle
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: "auto", label: "Auto Cycle" },
                    { id: "sunset", label: "Sunset" },
                    { id: "moonrise", label: "Moonrise" },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => onChangeSceneMode(mode.id)}
                    className={`h-8 rounded-[10px] border text-xs font-medium transition ${
                      sceneMode === mode.id
                        ? "border-[rgba(56,189,248,0.52)] bg-gradient-to-r from-[#fde68a]/20 via-[#ff85b3]/15 to-[#38bdf8]/20 text-[#f8fafc]"
                        : "border-[rgba(255,196,224,0.16)] bg-white/[0.04] text-[#94a3b8] hover:text-[#f8fafc]"
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* 3. Assistant Identity & Custom Prompt */}
        <div className="ios-glass rounded-[22px] p-4 sm:p-5">
          <div className="mb-3 flex items-center gap-2.5">
            <div className="grid h-8 w-8 place-items-center rounded-[10px] border border-[rgba(167,139,250,0.35)] bg-[#a78bfa]/15 text-[#a78bfa]">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[#f8fafc]">
                Assistant Identity &amp; Custom Prompt
              </h2>
              <p className="text-[11px] text-[#94a3b8]">
                Customize name, persona preset, tone &amp; system rules
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[#cbd5e1]">Assistant Name</span>
                <input
                  type="text"
                  maxLength={32}
                  value={draftProfile.assistant_name}
                  onChange={(e) =>
                    setDraftProfile((prev) => ({
                      ...prev,
                      assistant_name: e.target.value,
                    }))
                  }
                  className="h-9 rounded-[11px] border border-[rgba(255,196,224,0.18)] bg-[#060812]/65 px-3 text-xs text-[#f8fafc] focus:border-[#38bdf8] focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[#cbd5e1]">Language Preference</span>
                <select
                  value={draftProfile.language}
                  onChange={(e) =>
                    setDraftProfile((prev) => ({
                      ...prev,
                      language: e.target
                        .value as PersonalizationState["language"],
                    }))
                  }
                  className="h-9 rounded-[11px] border border-[rgba(255,196,224,0.18)] bg-[#060812]/85 px-2.5 text-xs text-[#f8fafc] focus:border-[#38bdf8] focus:outline-none"
                >
                  <option value="bilingual">EN + සිංහල</option>
                  <option value="english">English</option>
                  <option value="sinhala">සිංහල</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {PERSONA_OPTIONS.map((item) => {
                const active = draftProfile.persona === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() =>
                      setDraftProfile((prev) => ({ ...prev, persona: item.id }))
                    }
                    className={`flex items-center justify-between gap-2 rounded-[11px] border px-2.5 py-2 text-left transition ${
                      active
                        ? "border-[rgba(56,189,248,0.52)] bg-gradient-to-r from-[#ff85b3]/16 via-[#a78bfa]/15 to-[#38bdf8]/16"
                        : "border-[rgba(255,196,224,0.14)] bg-white/[0.03] hover:border-[rgba(255,133,179,0.4)]"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-[#f8fafc]">
                        {item.title}
                      </div>
                      <div className="truncate text-[10.5px] text-[#94a3b8]">
                        {item.subtitle}
                      </div>
                    </div>
                    <Check
                      className={`h-3.5 w-3.5 shrink-0 ${
                        active ? "text-[#38bdf8]" : "text-transparent"
                      }`}
                    />
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {TONE_OPTIONS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() =>
                    setDraftProfile((prev) => ({ ...prev, tone: t.id }))
                  }
                  className={`h-8 rounded-[10px] border text-xs font-medium transition ${
                    draftProfile.tone === t.id
                      ? "border-[rgba(56,189,248,0.52)] bg-[#38bdf8]/18 text-[#f8fafc]"
                      : "border-[rgba(255,196,224,0.14)] bg-white/[0.03] text-[#94a3b8]"
                  }`}
                >
                  {t.title}
                </button>
              ))}
            </div>

            <label className="flex flex-col gap-1 text-xs">
              <span className="text-[#cbd5e1]">
                Custom System Prompt / Instructions
              </span>
              <textarea
                rows={3}
                maxLength={1200}
                value={draftProfile.custom_prompt}
                onChange={(e) =>
                  setDraftProfile((prev) => ({
                    ...prev,
                    custom_prompt: e.target.value,
                  }))
                }
                placeholder="Add custom rules, response style, or anime persona guidance..."
                className="rounded-[11px] border border-[rgba(255,196,224,0.18)] bg-[#060812]/65 p-2.5 text-xs leading-relaxed text-[#f8fafc] placeholder:text-[#94a3b8] focus:border-[#38bdf8] focus:outline-none"
              />
            </label>
          </div>
        </div>

        {/* 4. User Profile & Voice (TTS/STT) */}
        <div className="ios-glass flex flex-col justify-between gap-4 rounded-[22px] p-4 sm:p-5">
          <div className="space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="grid h-8 w-8 place-items-center rounded-[10px] border border-[rgba(253,230,138,0.35)] bg-[#fde68a]/12 text-[#fde68a]">
                <UserCheck className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-[#f8fafc]">
                  User Details &amp; Voice (TTS / STT)
                </h2>
                <p className="text-[11px] text-[#94a3b8]">
                  Personal user context &amp; speech synthesis cadence
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[#cbd5e1]">Your Preferred Name</span>
                <input
                  type="text"
                  maxLength={48}
                  value={draftUser.preferred_name}
                  onChange={(e) =>
                    setDraftUser((prev) => ({
                      ...prev,
                      preferred_name: e.target.value,
                    }))
                  }
                  placeholder="How Aiko addresses you"
                  className="h-9 rounded-[11px] border border-[rgba(255,196,224,0.18)] bg-[#060812]/65 px-3 text-xs text-[#f8fafc] placeholder:text-[#94a3b8] focus:border-[#38bdf8] focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[#cbd5e1]">Work / Study Context</span>
                <input
                  type="text"
                  maxLength={80}
                  value={draftUser.role_context}
                  onChange={(e) =>
                    setDraftUser((prev) => ({
                      ...prev,
                      role_context: e.target.value,
                    }))
                  }
                  placeholder="e.g. Developer, Student..."
                  className="h-9 rounded-[11px] border border-[rgba(255,196,224,0.18)] bg-[#060812]/65 px-3 text-xs text-[#f8fafc] placeholder:text-[#94a3b8] focus:border-[#38bdf8] focus:outline-none"
                />
              </label>
            </div>

            <label className="flex flex-col gap-1 text-xs">
              <span className="text-[#cbd5e1]">User Context Notes</span>
              <textarea
                rows={2}
                maxLength={400}
                value={draftUser.notes}
                onChange={(e) =>
                  setDraftUser((prev) => ({ ...prev, notes: e.target.value }))
                }
                placeholder="Helpful preferences or workflow context for Aiko..."
                className="rounded-[11px] border border-[rgba(255,196,224,0.18)] bg-[#060812]/65 p-2 text-xs text-[#f8fafc] placeholder:text-[#94a3b8] focus:border-[#38bdf8] focus:outline-none"
              />
            </label>

            <div className="grid grid-cols-1 gap-2 border-t border-white/10 pt-2.5 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[#cbd5e1]">TTS Voice</span>
                <select
                  value={draftVoice.tts_voice}
                  onChange={(e) =>
                    setDraftVoice((prev) => ({
                      ...prev,
                      tts_voice: e.target.value,
                    }))
                  }
                  className="h-9 rounded-[11px] border border-[rgba(255,196,224,0.18)] bg-[#060812]/85 px-2.5 text-xs text-[#f8fafc] focus:border-[#38bdf8] focus:outline-none"
                >
                  <option value="">Auto (Preferred English)</option>
                  {voices.map((v) => (
                    <option key={`${v.name}-${v.lang}`} value={v.name}>
                      {v.name} ({v.lang})
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[#cbd5e1]">Mic (STT) Language</span>
                <select
                  value={draftVoice.stt_lang}
                  onChange={(e) =>
                    setDraftVoice((prev) => ({
                      ...prev,
                      stt_lang: e.target.value,
                    }))
                  }
                  className="h-9 rounded-[11px] border border-[rgba(255,196,224,0.18)] bg-[#060812]/85 px-2.5 text-xs text-[#f8fafc] focus:border-[#38bdf8] focus:outline-none"
                >
                  <option value="en-US">English (US)</option>
                  <option value="en-GB">English (UK)</option>
                  <option value="si-LK">සිංහල (Sri Lanka)</option>
                  <option value="ja-JP">日本語 (Japanese)</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-xs">
                <span className="flex justify-between text-[#cbd5e1]">
                  <span>Speech Rate</span>
                  <span className="font-mono-tabular text-[#38bdf8]">
                    {draftVoice.tts_rate.toFixed(2)}x
                  </span>
                </span>
                <input
                  type="range"
                  min={0.6}
                  max={1.6}
                  step={0.05}
                  value={draftVoice.tts_rate}
                  onChange={(e) =>
                    setDraftVoice((prev) => ({
                      ...prev,
                      tts_rate: Number(e.target.value),
                    }))
                  }
                  className="accent-[#38bdf8]"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs">
                <span className="flex justify-between text-[#cbd5e1]">
                  <span>Speech Pitch</span>
                  <span className="font-mono-tabular text-[#ff85b3]">
                    {draftVoice.tts_pitch.toFixed(2)}
                  </span>
                </span>
                <input
                  type="range"
                  min={0.6}
                  max={1.5}
                  step={0.05}
                  value={draftVoice.tts_pitch}
                  onChange={(e) =>
                    setDraftVoice((prev) => ({
                      ...prev,
                      tts_pitch: Number(e.target.value),
                    }))
                  }
                  className="accent-[#ff85b3]"
                />
              </label>
            </div>

            <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-[#cbd5e1]">
              <label className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={draftUser.enabled}
                  onChange={(e) =>
                    setDraftUser((prev) => ({
                      ...prev,
                      enabled: e.target.checked,
                    }))
                  }
                  className="h-3.5 w-3.5 accent-[#38bdf8]"
                />
                <span>Use User Profile</span>
              </label>
              <label className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={draftVoice.auto_speak}
                  onChange={(e) =>
                    setDraftVoice((prev) => ({
                      ...prev,
                      auto_speak: e.target.checked,
                    }))
                  }
                  className="h-3.5 w-3.5 accent-[#38bdf8]"
                />
                <span>Auto-speak Replies</span>
              </label>
              <label className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={draftVoice.mic_auto_send}
                  onChange={(e) =>
                    setDraftVoice((prev) => ({
                      ...prev,
                      mic_auto_send: e.target.checked,
                    }))
                  }
                  className="h-3.5 w-3.5 accent-[#38bdf8]"
                />
                <span>Mic Auto-send</span>
              </label>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleTestVoice}
                className="inline-flex h-8 items-center gap-1.5 rounded-[10px] border border-[rgba(255,196,224,0.2)] bg-white/[0.06] px-3 text-xs text-[#cbd5e1] hover:border-[#38bdf8]"
              >
                <Volume2 className="h-3.5 w-3.5 text-[#38bdf8]" />
                <span>Test Voice</span>
              </button>
              <button
                type="button"
                disabled={prefSaving}
                onClick={onResetDefaults}
                className="inline-flex h-8 items-center gap-1.5 rounded-[10px] border border-[rgba(255,196,224,0.2)] bg-white/[0.06] px-3 text-xs text-[#cbd5e1] hover:border-[#ff85b3]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset Defaults</span>
              </button>
            </div>

            <div className="flex items-center gap-2.5">
              {prefMsg && (
                <span className="text-xs text-emerald-400">{prefMsg}</span>
              )}
              <button
                type="button"
                disabled={prefSaving}
                onClick={handleSaveAllPreferences}
                className="inline-flex h-8 items-center rounded-[10px] border border-[rgba(56,189,248,0.52)] bg-gradient-to-r from-[#ff85b3]/30 via-[#a78bfa]/30 to-[#38bdf8]/35 px-4 text-xs font-semibold text-[#f8fafc] hover:border-[#38bdf8]"
              >
                {prefSaving ? "Saving..." : "Save All Settings"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
