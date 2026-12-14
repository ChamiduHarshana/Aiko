import { useEffect, useState } from "react";

export type OrbState = "idle" | "listening" | "thinking" | "speaking";

interface UniversalOrbProps {
  state: OrbState;
  muted: boolean;
  speechPulse: number;
  micSupported: boolean;
  activeToolLabel?: string | null;
  onActivate: () => void;
}

const COSMIC_STARS = [
  { x: 22, y: 26, r: 1.35, delay: "0s", color: "#fde68a" },
  { x: 76, y: 24, r: 1.15, delay: "0.7s", color: "#f8fafc" },
  { x: 28, y: 72, r: 1.4, delay: "1.4s", color: "#38bdf8" },
  { x: 78, y: 68, r: 1.3, delay: "0.3s", color: "#ff85b3" },
  { x: 16, y: 50, r: 1.05, delay: "1.9s", color: "#f8fafc" },
  { x: 84, y: 48, r: 1.25, delay: "1.1s", color: "#fde68a" },
  { x: 38, y: 18, r: 1.1, delay: "2.2s", color: "#a78bfa" },
  { x: 64, y: 18, r: 1.2, delay: "0.9s", color: "#38bdf8" },
  { x: 46, y: 38, r: 1.4, delay: "1.6s", color: "#fdf2f8" },
  { x: 58, y: 62, r: 1.3, delay: "0.5s", color: "#ff85b3" },
  { x: 36, y: 58, r: 1.15, delay: "2.0s", color: "#38bdf8" },
  { x: 66, y: 42, r: 1.1, delay: "1.3s", color: "#fde68a" },
];

const STATE_META: Record<
  OrbState | "muted",
  { label: string; hint: string; auraClass: string; dotColor: string }
> = {
  idle: {
    label: "Idle",
    hint: "Tap orb to speak or type below",
    auraClass: "from-[#a78bfa]/35 via-[#ff85b3]/24 to-[#38bdf8]/28",
    dotColor: "bg-[#fde68a]",
  },
  listening: {
    label: "Listening",
    hint: "Listening to your voice...",
    auraClass: "from-[#38bdf8]/48 via-[#ff85b3]/32 to-[#a78bfa]/36",
    dotColor: "bg-[#38bdf8]",
  },
  thinking: {
    label: "Thinking",
    hint: "Processing your request...",
    auraClass: "from-[#a78bfa]/48 via-[#fde68a]/24 to-[#38bdf8]/38",
    dotColor: "bg-[#a78bfa]",
  },
  speaking: {
    label: "Speaking",
    hint: "Aiko is speaking",
    auraClass: "from-[#ff85b3]/54 via-[#a78bfa]/38 to-[#38bdf8]/42",
    dotColor: "bg-[#ff85b3]",
  },
  muted: {
    label: "Muted",
    hint: "Voice output muted",
    auraClass: "from-[#94a3b8]/22 via-[#ff85b3]/20 to-[#a78bfa]/20",
    dotColor: "bg-rose-400",
  },
};

export function UniversalOrb({
  state,
  muted,
  speechPulse,
  micSupported,
  activeToolLabel,
  onActivate,
}: UniversalOrbProps) {
  const [speakingScale, setSpeakingScale] = useState(1);
  const visualMood: OrbState | "muted" =
    state === "idle" && muted ? "muted" : state;

  useEffect(() => {
    if (state !== "speaking") {
      setSpeakingScale(1);
      return;
    }

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) {
      setSpeakingScale(1.03);
      return;
    }

    let rafId = 0;
    const start = performance.now();

    const tick = (now: number) => {
      const t = (now - start) / 1000;
      const organic =
        1.045 +
        Math.sin(t * 7.2) * 0.048 +
        Math.sin(t * 11.8 + 0.7) * 0.028 +
        Math.cos(t * 4.1) * 0.018;
      const boundaryBoost = ((speechPulse % 3) + 1) * 0.008;
      setSpeakingScale(Number((organic + boundaryBoost).toFixed(4)));
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [state, speechPulse]);

  const meta = STATE_META[visualMood];
  const dynamicScale =
    state === "speaking"
      ? speakingScale
      : state === "listening"
        ? 1.05
        : state === "thinking"
          ? 1.02
          : 1;

  return (
    <div className="relative flex shrink-0 flex-col items-center justify-center pt-1.5 pb-0.5">
      <button
        type="button"
        onClick={onActivate}
        aria-label={
          micSupported
            ? `Universal AI Orb (${meta.label}) — click to toggle microphone`
            : `Universal AI Orb (${meta.label}) — click to focus prompt`
        }
        className="aiko-orb-vessel-size group relative grid cursor-pointer place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-6 focus-visible:outline-[#38bdf8]"
      >
        {/* Outer reactive cosmic aura */}
        <span
          aria-hidden="true"
          style={{
            transform: `scale(${dynamicScale * 1.07})`,
            transition:
              state === "speaking"
                ? "transform 110ms ease-out"
                : "transform 360ms ease-out",
          }}
          className={`animate-orb-aura pointer-events-none absolute -inset-3 rounded-full bg-gradient-to-tr blur-2xl ${meta.auraClass}`}
        />

        {/* Orbiting Miniature Moons, Meteoroids & Cosmic Cloud Wisps Around Sphere */}
        <svg
          aria-hidden="true"
          viewBox="-14 -14 128 128"
          className="pointer-events-none absolute -inset-3 h-[calc(100%+24px)] w-[calc(100%+24px)] overflow-visible"
        >
          <defs>
            <radialGradient id="orbitMoon" cx="35%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="55%" stopColor="#bae6fd" />
              <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.65" />
            </radialGradient>
            <radialGradient id="orbitSakuraMoon" cx="35%" cy="35%" r="70%">
              <stop offset="0%" stopColor="#fdf2f8" />
              <stop offset="60%" stopColor="#ff85b3" />
              <stop offset="100%" stopColor="#a78bfa" stopOpacity="0.7" />
            </radialGradient>
          </defs>

          {/* Outer Tilted Orbital Path 1: Miniature Moon + Rocky Meteoroid Pebbles */}
          <g
            className={
              state === "thinking" ? "animate-orb-spin-fast" : "animate-orb-spin"
            }
            style={{ transformOrigin: "50px 50px" }}
          >
            <ellipse
              cx="50"
              cy="50"
              rx="55"
              ry="16"
              transform="rotate(-18 50 50)"
              fill="none"
              stroke="rgba(255, 196, 224, 0.28)"
              strokeWidth="0.6"
              strokeDasharray="4 3"
            />
            <circle cx="-3" cy="66" r="3.1" fill="url(#orbitMoon)" />
            <circle cx="-4" cy="65.4" r="0.75" fill="rgba(15,23,42,0.28)" />
            <polygon
              points="102,31 105,33 103.5,35.8 100.8,34.6"
              fill="#cbd5e1"
              opacity="0.88"
            />
            <polygon
              points="20,35 22.3,36 21.2,38.1 19.2,37.3"
              fill="#94a3b8"
              opacity="0.82"
            />
            <circle cx="81" cy="40" r="1.15" fill="#fde68a" />
          </g>

          {/* Outer Tilted Orbital Path 2: Sakura Moon + Cosmic Cloud Wisps */}
          <g
            className="animate-orb-spin-rev"
            style={{ transformOrigin: "50px 50px" }}
          >
            <ellipse
              cx="50"
              cy="50"
              rx="52"
              ry="14"
              transform="rotate(24 50 50)"
              fill="none"
              stroke="rgba(56, 189, 248, 0.32)"
              strokeWidth="0.55"
            />
            <ellipse
              cx="96"
              cy="69"
              rx="5.6"
              ry="2.3"
              transform="rotate(24 96 69)"
              fill="rgba(167, 139, 250, 0.38)"
            />
            <ellipse
              cx="4"
              cy="31"
              rx="4.8"
              ry="1.9"
              transform="rotate(24 4 31)"
              fill="rgba(255, 133, 179, 0.36)"
            />
            <circle cx="91" cy="67" r="2.5" fill="url(#orbitSakuraMoon)" />
            <polygon
              points="8,32 10.2,30.9 11.2,33.1 8.9,34.1"
              fill="#e2e8f0"
              opacity="0.85"
            />
          </g>
        </svg>

        {/* Listening / Speaking ripple halo */}
        {(state === "listening" || state === "speaking") && (
          <span
            aria-hidden="true"
            style={{
              transform: `scale(${dynamicScale * 1.09})`,
              transition: "transform 140ms ease-out",
            }}
            className={`pointer-events-none absolute -inset-1.5 rounded-full border ${
              state === "speaking"
                ? "border-[#ff85b3]/50 shadow-[0_0_32px_rgba(255,133,179,0.3)]"
                : "border-[#38bdf8]/50 shadow-[0_0_28px_rgba(56,189,248,0.28)]"
            }`}
          />
        )}

        {/* Main Reactive Cosmic Sphere Vessel */}
        <div
          style={{
            transform: `scale(${dynamicScale})`,
            transition:
              state === "speaking"
                ? "transform 110ms cubic-bezier(0.22, 1, 0.36, 1)"
                : "transform 420ms cubic-bezier(0.22, 1, 0.36, 1)",
          }}
          className={`relative h-full w-full overflow-hidden rounded-full border border-[rgba(255,208,228,0.38)] shadow-[inset_0_2px_18px_rgba(255,255,255,0.28),inset_0_-20px_36px_rgba(7,9,19,0.75),0_16px_48px_rgba(7,9,19,0.75)] ${
            state === "idle" ? "animate-orb-breathe" : ""
          }`}
        >
          {/* Deep cosmic sphere interior */}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-[radial-gradient(circle_at_35%_30%,rgba(255,133,179,0.36)_0%,rgba(167,139,250,0.34)_34%,rgba(56,189,248,0.24)_60%,rgba(10,14,31,0.96)_90%)]"
          />

          {/* Inner nebula swirl */}
          <div
            aria-hidden="true"
            className={`absolute inset-2 rounded-full opacity-80 ${
              state === "thinking" ? "animate-orb-spin-fast" : "animate-orb-spin"
            }`}
            style={{
              background:
                "conic-gradient(from 40deg, rgba(255,133,179,0.32), rgba(56,189,248,0.16), rgba(167,139,250,0.38), rgba(253,230,138,0.2), rgba(255,133,179,0.32))",
              filter: "blur(9px)",
            }}
          />

          {/* Miniature Cosmic Universe Core (No Character Portrait) */}
          <svg
            aria-hidden="true"
            viewBox="0 0 100 100"
            className="absolute inset-0 h-full w-full"
          >
            <defs>
              <radialGradient id="universeCore" cx="50%" cy="48%" r="44%">
                <stop offset="0%" stopColor="#fde68a" stopOpacity="0.92" />
                <stop offset="22%" stopColor="#ff85b3" stopOpacity="0.58" />
                <stop offset="56%" stopColor="#a78bfa" stopOpacity="0.28" />
                <stop offset="78%" stopColor="#38bdf8" stopOpacity="0.14" />
                <stop offset="100%" stopColor="#070913" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="innerNebulaCloud" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#ffffff" stopOpacity="0.88" />
                <stop offset="45%" stopColor="#38bdf8" stopOpacity="0.34" />
                <stop offset="100%" stopColor="#070913" stopOpacity="0" />
              </radialGradient>
            </defs>

            <circle cx="50" cy="50" r="41" fill="url(#universeCore)" />

            {/* Delicate Inner Orbital Rings & Stardust */}
            <g
              className={
                state === "thinking" ? "animate-orb-spin-fast" : "animate-orb-spin"
              }
              style={{ transformOrigin: "50px 50px" }}
            >
              <ellipse
                cx="50"
                cy="50"
                rx="38"
                ry="14"
                transform="rotate(-24 50 50)"
                fill="none"
                stroke="rgba(255, 196, 224, 0.36)"
                strokeWidth="0.5"
                strokeDasharray="3 2.5"
              />
              <circle cx="85" cy="36" r="1.7" fill="#ff85b3" />
              <circle cx="15" cy="64" r="1.25" fill="#fde68a" />
            </g>

            <g
              className="animate-orb-spin-rev"
              style={{ transformOrigin: "50px 50px" }}
            >
              <ellipse
                cx="50"
                cy="50"
                rx="33"
                ry="11"
                transform="rotate(34 50 50)"
                fill="none"
                stroke="rgba(56, 189, 248, 0.42)"
                strokeWidth="0.5"
              />
              <circle cx="22" cy="31" r="1.5" fill="#38bdf8" />
              <circle cx="77" cy="68" r="1.3" fill="#a78bfa" />
            </g>

            <g
              className="animate-orb-spin"
              style={{ transformOrigin: "50px 50px", animationDuration: "22s" }}
            >
              <ellipse
                cx="50"
                cy="50"
                rx="24"
                ry="8.5"
                transform="rotate(-62 50 50)"
                fill="none"
                stroke="rgba(253, 230, 138, 0.32)"
                strokeWidth="0.4"
              />
              <circle cx="50" cy="26" r="1.1" fill="#fde68a" />
            </g>

            {COSMIC_STARS.map((star, idx) => (
              <circle
                key={idx}
                cx={star.x}
                cy={star.y}
                r={star.r}
                fill={star.color}
                className="animate-star-twinkle"
                style={{ animationDelay: star.delay }}
              />
            ))}

            {/* Luminous Galactic Heart */}
            <circle cx="50" cy="50" r="14" fill="url(#innerNebulaCloud)" opacity={visualMood === "muted" ? 0.55 : 0.92} />
            <circle cx="50" cy="50" r="5.5" fill="#ffffff" opacity={visualMood === "muted" ? 0.45 : 0.85} />
          </svg>

          {/* Frosted glass top specular reflection */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-6 top-2.5 h-11 rounded-full bg-gradient-to-b from-white/30 to-transparent blur-[1px]"
          />

          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-full ring-1 ring-inset ring-white/25 transition group-hover:ring-[#38bdf8]/60"
          />
        </div>
      </button>

      {/* Clean unboxed typographic metadata under Orb */}
      <div className="mt-3.5 flex flex-wrap items-center justify-center gap-1.5 text-xs text-[#cbd5e1]">
        <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${meta.dotColor}`} />
        <span className="font-mono-tabular font-medium text-[#f8fafc]">{meta.label}</span>
        <span aria-hidden="true" className="text-[#94a3b8]">·</span>
        <span className="text-[#cbd5e1]">
          {activeToolLabel ? `Running ${activeToolLabel}...` : meta.hint}
        </span>
      </div>
    </div>
  );
}
