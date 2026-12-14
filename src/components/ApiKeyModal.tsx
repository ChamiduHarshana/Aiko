import { useEffect, useState } from "react";
import {
  Eye,
  EyeOff,
  KeyRound,
  RotateCcw,
  Sparkles,
  Trash2,
  Volume2,
  X,
} from "lucide-react";

export type ModalTab = "key" | "identity" | "voice";

export interface PersonalizationState {
  assistant_name: string;
  persona: "assistant" | "coder" | "executive" | "analyst";
  tone: "friendly" | "sharp" | "analytical";
  language: "bilingual" | "english" | "sinhala";
  custom_prompt: string;
}

export interface UserProfileState {
  enabled: boolean;
  preferred_name: string;
  role_context: string;
  notes: string;
}

export interface VoiceSettingsState {
  auto_speak: boolean;
  tts_voice: string;
  tts_rate: number;
  tts_pitch: number;
  stt_lang: string;
  mic_auto_send: boolean;
}

interface ApiKeyModalProps {
  open: boolean;
  configured: boolean;
  maskedKey: string | null;
  source: "config" | "env" | "none";
  hasEnvFallback: boolean;
  profile: PersonalizationState;
  userProfile: UserProfileState;
  voiceSettings: VoiceSettingsState;
  onClose: () => void;
  onUpdated: () => Promise<void>;
  onSavePreferences: (payload: {
    personalization?: PersonalizationState;
    user_profile?: UserProfileState;
    voice_settings?: VoiceSettingsState;
  }) => Promise<boolean>;
  onResetDefaults: () => Promise<void>;
}

export function ApiKeyModal({
  open,
  configured,
  maskedKey,
  source,
  hasEnvFallback,
  profile,
  userProfile,
  voiceSettings,
  onClose,
  onUpdated,
  onSavePreferences,
  onResetDefaults,
}: ApiKeyModalProps) {
  const [tab, setTab] = useState<ModalTab>("key");
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{
    type: "idle" | "ok" | "err";
    text: string;
  }>({ type: "idle", text: "" });

  const [draftName, setDraftName] = useState(profile.assistant_name);
  const [draftPrompt, setDraftPrompt] = useState(profile.custom_prompt);
  const [draftUser, setDraftUser] = useState<UserProfileState>(userProfile);
  const [draftVoice, setDraftVoice] = useState<VoiceSettingsState>(voiceSettings);
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);

  useEffect(() => {
    if (open) {
      setTab("key");
      setApiKeyInput("");
      setShowKey(false);
      setStatusMsg({ type: "idle", text: "" });
      setDraftName(profile.assistant_name);
      setDraftPrompt(profile.custom_prompt);
      setDraftUser(userProfile);
      setDraftVoice(voiceSettings);

      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        const loadVoices = () => {
          setAvailableVoices(window.speechSynthesis.getVoices() || []);
        };
        loadVoices();
        window.speechSynthesis.onvoiceschanged = loadVoices;
      }
    }
  }, [open, profile, userProfile, voiceSettings]);

  useEffect(() => {
    if (!open) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [open, onClose]);

  if (!open) return null;

  async function handleSaveKey() {
    const trimmed = apiKeyInput.trim();
    if (!trimmed) {
      setStatusMsg({
        type: "err",
        text: "Please enter a Google AI Studio API key.",
      });
      return;
    }
    setSaving(true);
    setStatusMsg({ type: "idle", text: "Validating and saving key..." });
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ api_key: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusMsg({
          type: "err",
          text: data.detail || "Could not validate this API key.",
        });
      } else {
        setStatusMsg({
          type: "ok",
          text: data.warning || "API key saved and active immediately.",
        });
        await onUpdated();
        setTimeout(() => onClose(), 450);
      }
    } catch {
      setStatusMsg({
        type: "err",
        text: "Failed to reach the backend service.",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleRemoveKey() {
    setSaving(true);
    try {
      await fetch("/api/settings", { method: "DELETE" });
      await onUpdated();
      setStatusMsg({
        type: "idle",
        text: "Active API key removed.",
      });
    } catch {
      setStatusMsg({ type: "err", text: "Could not remove API key." });
    } finally {
      setSaving(false);
    }
  }

  async function handleRestoreWorkspaceKey() {
    setSaving(true);
    try {
      const res = await fetch("/api/settings/restore-env", { method: "POST" });
      if (res.ok) {
        await onUpdated();
        setStatusMsg({
          type: "ok",
          text: "Restored workspace environment API key.",
        });
        setTimeout(() => onClose(), 450);
      }
    } catch {
      setStatusMsg({ type: "err", text: "Could not restore workspace key." });
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveCustomize() {
    setSaving(true);
    setStatusMsg({ type: "idle", text: "Saving settings..." });
    const ok = await onSavePreferences({
      personalization: {
        ...profile,
        assistant_name: draftName.trim() || "Aiko",
        custom_prompt: draftPrompt.trim(),
      },
      user_profile: draftUser,
      voice_settings: draftVoice,
    });
    setSaving(false);
    setStatusMsg(
      ok
        ? { type: "ok", text: "Customization saved and active immediately." }
        : { type: "err", text: "Could not save customization preferences." }
    );
  }

  function handleTestVoice() {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(
      `Hello${draftUser.preferred_name ? `, ${draftUser.preferred_name}` : ""}. I am ${draftName.trim() || "Aiko"}, ready by the twilight horizon.`
    );
    const chosen = availableVoices.find((v) => v.name === draftVoice.tts_voice);
    if (chosen) u.voice = chosen;
    u.rate = draftVoice.tts_rate;
    u.pitch = draftVoice.tts_pitch;
    window.speechSynthesis.speak(u);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#070913]/75 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="api-key-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="ios-glass-strong aiko-scroll flex max-h-[90dvh] w-full max-w-xl flex-col overflow-y-auto rounded-[24px] p-5 shadow-2xl sm:p-6">
        <div className="mb-3 flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="grid h-9 w-9 shrink-0 place-items-center rounded-[12px] border border-[rgba(255,133,179,0.35)] bg-[#ff85b3]/12 text-[#ff85b3]">
              <KeyRound className="h-4 w-4" />
            </div>
            <div>
              <h2
                id="api-key-modal-title"
                className="text-base font-semibold text-[#f8fafc]"
              >
                Aiko Settings &amp; API Key
              </h2>
              <p className="font-mono-tabular text-xs text-[#94a3b8]">
                {configured && maskedKey
                  ? `Active Key: ${maskedKey} (${source === "config" ? "custom" : "workspace"})`
                  : "API Key Status: Missing"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="grid h-8 w-8 place-items-center rounded-[12px] text-[#94a3b8] transition hover:bg-white/10 hover:text-[#f8fafc] focus-visible:outline-2 focus-visible:outline-[#38bdf8]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Clean Modal Tab Switcher */}
        <div className="mb-4 grid grid-cols-3 gap-1.5 rounded-[14px] border border-[rgba(255,196,224,0.16)] bg-[#060812]/55 p-1">
          <button
            type="button"
            onClick={() => {
              setTab("key");
              setStatusMsg({ type: "idle", text: "" });
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-[10px] py-1.5 text-xs font-medium transition ${
              tab === "key"
                ? "bg-[#ff85b3]/22 text-[#f8fafc] ring-1 ring-[rgba(255,133,179,0.45)]"
                : "text-[#94a3b8] hover:text-[#f8fafc]"
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
            <span>API Key</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("identity");
              setStatusMsg({ type: "idle", text: "" });
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-[10px] py-1.5 text-xs font-medium transition ${
              tab === "identity"
                ? "bg-[#a78bfa]/22 text-[#f8fafc] ring-1 ring-[rgba(167,139,250,0.45)]"
                : "text-[#94a3b8] hover:text-[#f8fafc]"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Prompt &amp; User</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("voice");
              setStatusMsg({ type: "idle", text: "" });
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-[10px] py-1.5 text-xs font-medium transition ${
              tab === "voice"
                ? "bg-[#38bdf8]/22 text-[#f8fafc] ring-1 ring-[rgba(56,189,248,0.45)]"
                : "text-[#94a3b8] hover:text-[#f8fafc]"
            }`}
          >
            <Volume2 className="h-3.5 w-3.5" />
            <span>Voice (TTS/STT)</span>
          </button>
        </div>

        {tab === "key" && (
          <>
            <p className="mb-4 text-sm leading-relaxed text-[#cbd5e1]">
              Enter or replace your Google AI Studio API key below. It is saved
              locally in{" "}
              <span className="font-mono-tabular text-[#f8fafc]">
                aiko_config.json
              </span>{" "}
              next to the app and applied immediately without restarting.
            </p>

            <div className="mb-3 flex items-center gap-2">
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
                aria-label="Google AI Studio API key"
                className="font-mono-tabular h-10 min-w-0 flex-1 rounded-[12px] border border-[rgba(255,196,224,0.2)] bg-[#070913]/75 px-3 text-sm text-[#f8fafc] placeholder:text-[#94a3b8] focus:border-[#38bdf8] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowKey((prev) => !prev)}
                aria-label={showKey ? "Hide API key" : "Show API key"}
                className="inline-flex h-10 items-center gap-1.5 rounded-[12px] border border-[rgba(255,196,224,0.2)] bg-white/[0.06] px-3 text-xs font-medium text-[#cbd5e1] transition hover:border-[rgba(56,189,248,0.5)] hover:text-[#f8fafc]"
              >
                {showKey ? (
                  <>
                    <EyeOff className="h-3.5 w-3.5" />
                    <span>Hide</span>
                  </>
                ) : (
                  <>
                    <Eye className="h-3.5 w-3.5" />
                    <span>Show</span>
                  </>
                )}
              </button>
            </div>

            <div className="mb-4 min-h-[20px] text-xs">
              {statusMsg.text && (
                <span
                  className={
                    statusMsg.type === "err"
                      ? "text-rose-400"
                      : statusMsg.type === "ok"
                        ? "text-emerald-400"
                        : "text-[#94a3b8]"
                  }
                >
                  {statusMsg.text}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={saving || !configured}
                  onClick={handleRemoveKey}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[12px] border border-rose-400/30 bg-rose-500/10 px-3 text-xs font-medium text-rose-300 transition hover:border-rose-400 hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Remove Key</span>
                </button>

                {hasEnvFallback && source !== "env" && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleRestoreWorkspaceKey}
                    className="inline-flex min-h-[38px] items-center rounded-[12px] border border-[rgba(255,196,224,0.2)] bg-white/[0.06] px-3 text-xs font-medium text-[#cbd5e1] transition hover:border-[rgba(56,189,248,0.5)] hover:text-[#f8fafc]"
                  >
                    Use Workspace Key
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex min-h-[38px] items-center rounded-[12px] border border-[rgba(255,196,224,0.2)] bg-white/[0.06] px-4 text-xs font-medium text-[#cbd5e1] transition hover:border-[rgba(56,189,248,0.5)] hover:text-[#f8fafc]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveKey}
                  className="inline-flex min-h-[38px] items-center rounded-[12px] border border-[rgba(56,189,248,0.5)] bg-gradient-to-r from-[#ff85b3]/30 via-[#a78bfa]/30 to-[#38bdf8]/35 px-4 text-xs font-semibold text-[#f8fafc] transition hover:border-[#38bdf8] disabled:opacity-50"
                >
                  {saving ? "Saving..." : "Save Key"}
                </button>
              </div>
            </div>
          </>
        )}

        {tab === "identity" && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[#cbd5e1]">Assistant Name</span>
                <input
                  type="text"
                  maxLength={32}
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  className="h-9 rounded-[11px] border border-[rgba(255,196,224,0.2)] bg-[#070913]/75 px-3 text-xs text-[#f8fafc] focus:border-[#38bdf8] focus:outline-none"
                />
              </label>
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
                  className="h-9 rounded-[11px] border border-[rgba(255,196,224,0.2)] bg-[#070913]/75 px-3 text-xs text-[#f8fafc] placeholder:text-[#94a3b8] focus:border-[#38bdf8] focus:outline-none"
                />
              </label>
            </div>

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
                placeholder="e.g. Full-stack developer, CS student..."
                className="h-9 rounded-[11px] border border-[rgba(255,196,224,0.2)] bg-[#070913]/75 px-3 text-xs text-[#f8fafc] placeholder:text-[#94a3b8] focus:border-[#38bdf8] focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-1 text-xs">
              <span className="text-[#cbd5e1]">Custom System Instructions</span>
              <textarea
                rows={3}
                maxLength={1200}
                value={draftPrompt}
                onChange={(e) => setDraftPrompt(e.target.value)}
                placeholder="Add custom rules, style guidelines, or personality notes..."
                className="rounded-[11px] border border-[rgba(255,196,224,0.2)] bg-[#070913]/75 p-2.5 text-xs leading-relaxed text-[#f8fafc] placeholder:text-[#94a3b8] focus:border-[#38bdf8] focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-1 text-xs">
              <span className="text-[#cbd5e1]">User Context Notes</span>
              <textarea
                rows={2}
                maxLength={400}
                value={draftUser.notes}
                onChange={(e) =>
                  setDraftUser((prev) => ({ ...prev, notes: e.target.value }))
                }
                placeholder="Helpful facts or preferences Aiko should keep in mind..."
                className="rounded-[11px] border border-[rgba(255,196,224,0.2)] bg-[#070913]/75 p-2.5 text-xs leading-relaxed text-[#f8fafc] placeholder:text-[#94a3b8] focus:border-[#38bdf8] focus:outline-none"
              />
            </label>

            <label className="flex cursor-pointer items-center gap-2 text-xs text-[#cbd5e1]">
              <input
                type="checkbox"
                checked={draftUser.enabled}
                onChange={(e) =>
                  setDraftUser((prev) => ({ ...prev, enabled: e.target.checked }))
                }
                className="h-3.5 w-3.5 accent-[#38bdf8]"
              />
              <span>Include user details in Aiko&apos;s system context</span>
            </label>

            {statusMsg.text && (
              <div
                className={`text-xs ${
                  statusMsg.type === "err"
                    ? "text-rose-400"
                    : statusMsg.type === "ok"
                      ? "text-emerald-400"
                      : "text-[#94a3b8]"
                }`}
              >
                {statusMsg.text}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                disabled={saving}
                onClick={async () => {
                  setSaving(true);
                  await onResetDefaults();
                  setSaving(false);
                  setStatusMsg({ type: "ok", text: "Reset to defaults." });
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-[11px] border border-[rgba(255,196,224,0.2)] bg-white/[0.06] px-3 text-xs text-[#cbd5e1] hover:border-[#ff85b3]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset Defaults</span>
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveCustomize}
                className="inline-flex h-9 items-center rounded-[11px] border border-[rgba(56,189,248,0.5)] bg-gradient-to-r from-[#ff85b3]/30 via-[#a78bfa]/30 to-[#38bdf8]/35 px-4 text-xs font-semibold text-[#f8fafc] hover:border-[#38bdf8]"
              >
                {saving ? "Saving..." : "Save Profile & Prompt"}
              </button>
            </div>
          </div>
        )}

        {tab === "voice" && (
          <div className="space-y-3">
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
                className="h-9 rounded-[11px] border border-[rgba(255,196,224,0.2)] bg-[#070913]/85 px-2.5 text-xs text-[#f8fafc] focus:border-[#38bdf8] focus:outline-none"
              >
                <option value="">Auto (Preferred Female / System English)</option>
                {availableVoices.map((v) => (
                  <option key={`${v.name}-${v.lang}`} value={v.name}>
                    {v.name} ({v.lang})
                  </option>
                ))}
              </select>
            </label>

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

            <label className="flex flex-col gap-1 text-xs">
              <span className="text-[#cbd5e1]">Speech-to-Text (Mic) Language</span>
              <select
                value={draftVoice.stt_lang}
                onChange={(e) =>
                  setDraftVoice((prev) => ({ ...prev, stt_lang: e.target.value }))
                }
                className="h-9 rounded-[11px] border border-[rgba(255,196,224,0.2)] bg-[#070913]/85 px-2.5 text-xs text-[#f8fafc] focus:border-[#38bdf8] focus:outline-none"
              >
                <option value="en-US">English (US)</option>
                <option value="en-GB">English (UK)</option>
                <option value="si-LK">සිංහල (Sri Lanka)</option>
                <option value="ja-JP">日本語 (Japanese)</option>
              </select>
            </label>

            <div className="flex flex-col gap-2 text-xs text-[#cbd5e1]">
              <label className="flex cursor-pointer items-center gap-2">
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
                <span>Auto-speak replies aloud</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2">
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
                <span>Auto-send voice transcript immediately after speaking</span>
              </label>
            </div>

            {statusMsg.text && (
              <div
                className={`text-xs ${
                  statusMsg.type === "err"
                    ? "text-rose-400"
                    : statusMsg.type === "ok"
                      ? "text-emerald-400"
                      : "text-[#94a3b8]"
                }`}
              >
                {statusMsg.text}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={handleTestVoice}
                className="inline-flex h-9 items-center gap-1.5 rounded-[11px] border border-[rgba(255,196,224,0.2)] bg-white/[0.06] px-3 text-xs text-[#cbd5e1] hover:border-[#38bdf8]"
              >
                <Volume2 className="h-3.5 w-3.5 text-[#38bdf8]" />
                <span>Test Voice</span>
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveCustomize}
                className="inline-flex h-9 items-center rounded-[11px] border border-[rgba(56,189,248,0.5)] bg-gradient-to-r from-[#ff85b3]/30 via-[#a78bfa]/30 to-[#38bdf8]/35 px-4 text-xs font-semibold text-[#f8fafc] hover:border-[#38bdf8]"
              >
                {saving ? "Saving..." : "Save Voice Settings"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
