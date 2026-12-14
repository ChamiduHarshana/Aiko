import { useEffect, useRef, useState } from "react";

export type AmbientIntensity = "full" | "gentle" | "off";
export type SceneMode = "auto" | "sunset" | "moonrise";

interface OceanTwilightBackdropProps {
  intensity: AmbientIntensity;
  sceneMode: SceneMode;
  onPhaseChange?: (label: string, warmthRatio: number) => void;
}

interface SakuraPetal {
  x: number;
  y: number;
  size: number;
  vx: number;
  vy: number;
  swayPhase: number;
  swayAmp: number;
  rot: number;
  rotSpeed: number;
  opacity: number;
  pinkVariant: boolean;
}

interface SnowFlake {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  driftPhase: number;
  opacity: number;
}

interface FireflyMote {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  phase: number;
  speed: number;
  gold: boolean;
}

const TWILIGHT_STARS = [
  { x: "9%", y: "14%", s: 2, d: "0s" },
  { x: "18%", y: "24%", s: 1.5, d: "1.1s" },
  { x: "29%", y: "10%", s: 2, d: "0.4s" },
  { x: "42%", y: "18%", s: 1.5, d: "1.8s" },
  { x: "55%", y: "9%", s: 2, d: "0.7s" },
  { x: "68%", y: "22%", s: 1.5, d: "2.2s" },
  { x: "79%", y: "13%", s: 2.2, d: "0.9s" },
  { x: "89%", y: "26%", s: 1.5, d: "1.5s" },
  { x: "15%", y: "36%", s: 1.5, d: "2.4s" },
  { x: "74%", y: "34%", s: 1.8, d: "0.3s" },
  { x: "93%", y: "38%", s: 1.6, d: "1.9s" },
  { x: "48%", y: "29%", s: 1.4, d: "2.6s" },
];

export function OceanTwilightBackdrop({
  intensity,
  sceneMode,
  onPhaseChange,
}: OceanTwilightBackdropProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [cycleProgress, setCycleProgress] = useState<number>(() =>
    sceneMode === "moonrise" ? 0.8 : 0.18
  );

  // Smooth sunset-to-moonrise sky & celestial cycle
  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (sceneMode === "sunset") {
      setCycleProgress(0.18);
      onPhaseChange?.("Sunset Twilight", 0.82);
      return;
    }
    if (sceneMode === "moonrise") {
      setCycleProgress(0.8);
      onPhaseChange?.("Moonrise Night", 0.14);
      return;
    }

    if (prefersReduced) {
      setCycleProgress(0.35);
      onPhaseChange?.("Twilight Horizon", 0.6);
      return;
    }

    const cycleMs = 56000;
    const startEpoch = performance.now() - 0.16 * cycleMs;
    let lastLabel = "";

    const update = () => {
      const elapsed = (performance.now() - startEpoch) % cycleMs;
      const p = elapsed / cycleMs;
      setCycleProgress(p);

      const warmth = Math.max(0, Math.min(1, Math.cos(p * Math.PI * 2) * 0.5 + 0.5));
      const nextLabel =
        warmth > 0.62
          ? "Sunset Twilight"
          : warmth > 0.34
            ? "Dusk Horizon"
            : "Moonrise Night";
      if (nextLabel !== lastLabel) {
        lastLabel = nextLabel;
        onPhaseChange?.(nextLabel, warmth);
      }
    };

    update();
    const interval = window.setInterval(update, 180);
    return () => window.clearInterval(interval);
  }, [sceneMode, onPhaseChange]);

  // Falling Sakura Petals, Soft Snow & Warm Golden-Cyan Firefly Motes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (intensity === "off" || prefersReduced) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }

    let width = window.innerWidth;
    let height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const petalCount = intensity === "full" ? 24 : 10;
    const snowCount = intensity === "full" ? 38 : 16;
    const fireflyCount = intensity === "full" ? 18 : 8;

    const petals: SakuraPetal[] = Array.from({ length: petalCount }, (_, i) => {
      const foreground = i % 3 === 0;
      return {
        x: Math.random() * width,
        y: Math.random() * height,
        size: foreground ? 7.5 + Math.random() * 4.5 : 4 + Math.random() * 3.2,
        vx: foreground ? -18 - Math.random() * 18 : -9 - Math.random() * 10,
        vy: foreground ? 30 + Math.random() * 24 : 16 + Math.random() * 16,
        swayPhase: Math.random() * Math.PI * 2,
        swayAmp: foreground ? 16 + Math.random() * 18 : 8 + Math.random() * 10,
        rot: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * (foreground ? 1.4 : 0.8),
        opacity: foreground ? 0.55 + Math.random() * 0.32 : 0.25 + Math.random() * 0.25,
        pinkVariant: Math.random() > 0.28,
      };
    });

    const snow: SnowFlake[] = Array.from({ length: snowCount }, (_, i) => {
      const foreground = i % 4 === 0;
      return {
        x: Math.random() * width,
        y: Math.random() * height,
        r: foreground ? 2.1 + Math.random() * 1.4 : 0.9 + Math.random() * 1.1,
        vx: -5 + Math.random() * 10,
        vy: foreground ? 26 + Math.random() * 20 : 12 + Math.random() * 14,
        driftPhase: Math.random() * Math.PI * 2,
        opacity: foreground ? 0.48 + Math.random() * 0.34 : 0.2 + Math.random() * 0.24,
      };
    });

    const fireflies: FireflyMote[] = Array.from({ length: fireflyCount }, () => ({
      x: Math.random() * width,
      y: height * (0.24 + Math.random() * 0.6),
      r: 1.4 + Math.random() * 1.9,
      vx: (Math.random() - 0.5) * 13,
      vy: (Math.random() - 0.5) * 9,
      phase: Math.random() * Math.PI * 2,
      speed: 1.4 + Math.random() * 1.6,
      gold: Math.random() > 0.38,
    }));

    let rafId = 0;
    let lastTime = performance.now();

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      ctx.clearRect(0, 0, width, height);

      // Warm Golden-Cyan Firefly Motes floating gently near horizon & sky
      for (const ff of fireflies) {
        ff.phase += dt * ff.speed;
        ff.x += (ff.vx + Math.cos(ff.phase * 0.8) * 6) * dt;
        ff.y += (ff.vy + Math.sin(ff.phase) * 5) * dt;

        if (ff.x < -10) ff.x = width + 10;
        if (ff.x > width + 10) ff.x = -10;
        if (ff.y < height * 0.16) ff.y = height * 0.78;
        if (ff.y > height * 0.84) ff.y = height * 0.22;

        const glow = 0.25 + (Math.sin(ff.phase) * 0.5 + 0.5) * 0.65;
        const rgb = ff.gold ? "253, 230, 138" : "56, 189, 248";

        ctx.beginPath();
        ctx.arc(ff.x, ff.y, ff.r * 3.4, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${rgb}, ${glow * 0.2})`;
        ctx.fill();

        ctx.beginPath();
        ctx.arc(ff.x, ff.y, ff.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${rgb}, ${glow})`;
        ctx.fill();
      }

      // Soft Depth-Layered Glowing Snow Particles
      for (const flake of snow) {
        flake.driftPhase += dt * 1.1;
        flake.x += (flake.vx + Math.sin(flake.driftPhase) * 9) * dt;
        flake.y += flake.vy * dt;

        if (flake.y > height + 14) {
          flake.x = Math.random() * width;
          flake.y = -10 - Math.random() * 30;
        }
        if (flake.x < -12) flake.x = width + 10;
        if (flake.x > width + 12) flake.x = -10;

        ctx.beginPath();
        ctx.arc(flake.x, flake.y, flake.r * 2.1, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(224, 242, 254, ${flake.opacity * 0.22})`;
        ctx.fill();

        ctx.beginPath();
        ctx.arc(flake.x, flake.y, flake.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(248, 250, 252, ${flake.opacity})`;
        ctx.fill();
      }

      // Graceful Depth-Layered Sakura Petals with Soft Notch
      for (const petal of petals) {
        petal.swayPhase += dt * 1.4;
        petal.x += (petal.vx + Math.sin(petal.swayPhase) * petal.swayAmp) * dt;
        petal.y += petal.vy * dt;
        petal.rot += petal.rotSpeed * dt;

        if (petal.y > height + 24 || petal.x < -36) {
          petal.x = Math.random() * (width + 120);
          petal.y = -18 - Math.random() * 40;
        }

        ctx.save();
        ctx.translate(petal.x, petal.y);
        ctx.rotate(petal.rot);
        ctx.globalAlpha = petal.opacity;
        ctx.fillStyle = petal.pinkVariant ? "#ff85b3" : "#fbcfe8";

        const s = petal.size;
        ctx.beginPath();
        ctx.moveTo(0, s * 0.78);
        ctx.bezierCurveTo(s * 0.96, s * 0.25, s * 0.78, -s * 0.85, s * 0.22, -s * 0.72);
        ctx.lineTo(0, -s * 0.45);
        ctx.lineTo(-s * 0.22, -s * 0.72);
        ctx.bezierCurveTo(-s * 0.78, -s * 0.85, -s * 0.96, s * 0.25, 0, s * 0.78);
        ctx.fill();

        if (s > 7) {
          ctx.fillStyle = "rgba(255, 255, 255, 0.28)";
          ctx.beginPath();
          ctx.ellipse(0, s * 0.08, s * 0.22, s * 0.35, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
    };
  }, [intensity]);

  const warmth = Math.max(0, Math.min(1, Math.cos(cycleProgress * Math.PI * 2) * 0.5 + 0.5));
  const moonStrength = 1 - warmth;

  const sunTopPct = 43 + (1 - warmth) * 31;
  const sunOpacity = Math.max(0, Math.min(1, (warmth - 0.12) / 0.55));

  const moonTopPct = 71 - moonStrength * 53;
  const moonOpacity = Math.max(0, Math.min(1, (moonStrength - 0.1) / 0.5));

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
    >
      {/* Midnight Indigo Base Sky */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "linear-gradient(180deg, #040714 0%, #09112b 42%, #131d40 68%, #060812 100%)",
        }}
      />

      {/* Sunset Sakura-Amber Twilight Overlay */}
      <div
        className="absolute inset-0 transition-opacity duration-300"
        style={{
          opacity: warmth,
          background:
            "linear-gradient(180deg, #120d2c 0%, #3a1b47 36%, #9a345c 56%, #ea7e66 67%, #14132a 100%)",
        }}
      />

      {/* Twilight Stars */}
      <div
        className="absolute inset-x-0 top-0 h-[66%] transition-opacity duration-500"
        style={{ opacity: 0.22 + moonStrength * 0.75 }}
      >
        {TWILIGHT_STARS.map((star, i) => (
          <span
            key={i}
            className="animate-star-twinkle absolute rounded-full bg-[#f8fafc]"
            style={{
              left: star.x,
              top: star.y,
              width: `${star.s}px`,
              height: `${star.s}px`,
              animationDelay: star.d,
              boxShadow: "0 0 6px rgba(224, 242, 254, 0.7)",
            }}
          />
        ))}
      </div>

      {/* Setting Warm Sun */}
      <div
        className="absolute left-[38%] -translate-x-1/2 -translate-y-1/2 rounded-full"
        style={{
          top: `${sunTopPct}%`,
          width: "120px",
          height: "120px",
          opacity: sunOpacity,
          background:
            "radial-gradient(circle, #fef3c7 0%, #fb923c 44%, rgba(255, 133, 179, 0.45) 72%, transparent 100%)",
          boxShadow: "0 0 70px rgba(251, 146, 60, 0.55)",
        }}
      />

      {/* Rising Luminous Moon */}
      <div
        className="absolute left-[66%] -translate-x-1/2 -translate-y-1/2 rounded-full"
        style={{
          top: `${moonTopPct}%`,
          width: "82px",
          height: "82px",
          opacity: moonOpacity,
          background:
            "radial-gradient(circle at 36% 36%, #ffffff 0%, #e0f2fe 58%, rgba(56, 189, 248, 0.25) 100%)",
          boxShadow:
            "0 0 46px rgba(186, 230, 253, 0.55), 0 0 95px rgba(56, 189, 248, 0.22)",
        }}
      />

      {/* Ocean Horizon & Shimmering Reflections */}
      <div
        className="absolute inset-x-0 bottom-0 top-[66%] overflow-hidden border-t border-white/10"
        style={{
          background:
            "linear-gradient(180deg, rgba(13, 25, 54, 0.92) 0%, rgba(8, 16, 38, 0.96) 52%, #050812 100%)",
        }}
      >
        <div
          className="absolute inset-0"
          style={{
            opacity: warmth * 0.85,
            background:
              "radial-gradient(ellipse 55% 65% at 38% 0%, rgba(251, 146, 60, 0.42), rgba(255, 133, 179, 0.16) 45%, transparent 78%)",
          }}
        />

        <div
          className="animate-ocean-a absolute left-[38%] top-0 h-full w-40 -translate-x-1/2"
          style={{
            opacity: sunOpacity * 0.68,
            background:
              "repeating-linear-gradient(180deg, rgba(253, 230, 138, 0.5) 0px, rgba(251, 146, 60, 0.35) 3px, transparent 5px, transparent 14px)",
            maskImage:
              "radial-gradient(ellipse 65% 95% at 50% 0%, black 25%, transparent 85%)",
            WebkitMaskImage:
              "radial-gradient(ellipse 65% 95% at 50% 0%, black 25%, transparent 85%)",
          }}
        />

        <div
          className="animate-ocean-b absolute left-[66%] top-0 h-full w-32 -translate-x-1/2"
          style={{
            opacity: moonOpacity * 0.72,
            background:
              "repeating-linear-gradient(180deg, rgba(224, 242, 254, 0.55) 0px, rgba(56, 189, 248, 0.3) 3px, transparent 5px, transparent 15px)",
            maskImage:
              "radial-gradient(ellipse 60% 95% at 50% 0%, black 20%, transparent 82%)",
            WebkitMaskImage:
              "radial-gradient(ellipse 60% 95% at 50% 0%, black 20%, transparent 82%)",
          }}
        />

        {/* Faint drifting boat light along calm horizon */}
        <div className="animate-boat-glide absolute left-[52%] top-2.5 flex items-center gap-1">
          <span
            className="h-1.5 w-1.5 rounded-full bg-[#fde68a]"
            style={{ boxShadow: "0 0 8px #fde68a, 0 0 16px rgba(251,146,60,0.8)" }}
          />
          <span className="h-[1px] w-4 bg-gradient-to-r from-[#fde68a]/50 to-transparent" />
        </div>

        <div
          className="animate-ocean-a absolute -inset-x-6 top-4 h-10 opacity-30"
          style={{
            background:
              "repeating-linear-gradient(90deg, transparent 0px, rgba(255,255,255,0.22) 60px, transparent 120px)",
            filter: "blur(1px)",
          }}
        />
        <div
          className="animate-ocean-b absolute -inset-x-6 top-14 h-16 opacity-22"
          style={{
            background:
              "repeating-linear-gradient(90deg, transparent 0px, rgba(186,230,253,0.22) 90px, transparent 180px)",
            filter: "blur(1.5px)",
          }}
        />
      </div>

      {/* Multi-Depth Coastal Silhouettes, Distant Pines, Torii Gate & Warm Shoreline Lanterns */}
      <svg
        viewBox="0 0 1440 240"
        preserveAspectRatio="none"
        className="absolute bottom-[31%] left-0 h-[136px] w-full"
      >
        {/* Distant misty mountain ridges */}
        <path
          d="M0,240 L0,164 Q180,104 390,148 Q580,185 780,166 Q980,142 1210,130 Q1330,124 1440,142 L1440,240 Z"
          fill="rgba(12, 16, 36, 0.56)"
        />
        {/* Mid-depth pine headland on left & rocky cape on right */}
        <path
          d="M0,240 L0,158 Q85,140 165,154 L195,142 L212,158 L245,146 L268,165 Q360,185 520,214 L600,240 Z"
          fill="rgba(8, 11, 24, 0.85)"
        />
        <path
          d="M1110,240 Q1220,202 1295,186 L1320,170 L1338,182 L1385,168 L1440,175 L1440,240 Z"
          fill="rgba(8, 11, 24, 0.88)"
        />
        {/* Foreground rocky point & Japanese Torii Gate */}
        <path d="M90,240 Q175,204 280,224 L340,240 Z" fill="#060812" />
        <g transform="translate(152, 112)" fill="#060812">
          <path d="M-4,6 Q34,12 72,6 L75,0 Q34,6 -7,0 Z" />
          <rect x="4" y="16" width="60" height="4.5" rx="1" />
          <rect x="31.5" y="7" width="5" height="10" />
          <rect x="13" y="7" width="6" height="54" />
          <rect x="49" y="7" width="6" height="54" />
        </g>
      </svg>

      {/* Warm Distant Shoreline & Torii Lantern Glows */}
      <div className="animate-lantern-glow absolute bottom-[34.5%] left-[12.2%] h-2 w-2 rounded-full bg-[#fde68a] shadow-[0_0_12px_#fde68a,0_0_22px_rgba(251,146,60,0.85)]" />
      <div
        className="animate-lantern-glow absolute bottom-[34.2%] left-[16.4%] h-1.5 w-1.5 rounded-full bg-[#fde68a] shadow-[0_0_10px_#fde68a]"
        style={{ animationDelay: "1.1s" }}
      />
      <div
        className="animate-lantern-glow absolute bottom-[35.4%] left-[88.5%] h-1.5 w-1.5 rounded-full bg-[#fde68a] shadow-[0_0_10px_#fde68a]"
        style={{ animationDelay: "1.8s" }}
      />
      <div
        className="animate-lantern-glow absolute bottom-[35.1%] left-[91.2%] h-1 w-1 rounded-full bg-[#ff85b3] shadow-[0_0_8px_#ff85b3]"
        style={{ animationDelay: "0.6s" }}
      />

      {/* Falling Sakura, Soft Snow & Firefly Canvas */}
      <canvas ref={canvasRef} className="absolute inset-0 block h-full w-full" />
    </div>
  );
}
