"use client";

import { useEffect, useRef } from "react";
import type { SessionStatus } from "@/lib/voice/voice-session";

const LABELS: Record<SessionStatus, string> = {
  idle: "Ready",
  connecting: "Connecting…",
  listening: "Listening",
  thinking: "Thinking…",
  speaking: "Speaking",
};

/** Audio-reactive orb: grows with your voice while listening and with the agent's while speaking. */
export function Orb({ status, getLevels }: { status: SessionStatus; getLevels: () => { mic: number; out: number } }) {
  const core = useRef<HTMLDivElement>(null);
  const halo = useRef<HTMLDivElement>(null);
  const statusRef = useRef(status);
  statusRef.current = status;

  useEffect(() => {
    let raf = 0;
    let smooth = 0;
    const tick = () => {
      const { mic, out } = getLevels();
      const s = statusRef.current;
      const target = s === "speaking" ? out * 3 : s === "listening" ? mic : 0;
      smooth += (Math.min(target, 1) - smooth) * 0.25;
      const t = performance.now() / 1000;
      const breathe = s === "thinking" ? 0.04 * Math.sin(t * 5) : s === "idle" ? 0.015 * Math.sin(t * 1.5) : 0;
      if (core.current) core.current.style.transform = `scale(${1 + smooth * 0.35 + breathe})`;
      if (halo.current) {
        halo.current.style.transform = `scale(${1.1 + smooth * 0.8})`;
        halo.current.style.opacity = String(0.25 + smooth * 0.6);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [getLevels]);

  const gradient =
    status === "speaking"
      ? "from-accent-2 to-accent"
      : status === "thinking"
        ? "from-accent to-fuchsia-500"
        : status === "listening"
          ? "from-accent to-accent-2"
          : "from-zinc-600 to-zinc-800";

  return (
    <div className="flex flex-col items-center gap-5">
      <div className="relative flex h-44 w-44 items-center justify-center">
        <div ref={halo} className={`absolute inset-4 rounded-full bg-gradient-to-br ${gradient} blur-2xl transition-colors duration-500`} />
        <div
          ref={core}
          className={`relative h-32 w-32 rounded-full bg-gradient-to-br ${gradient} shadow-2xl transition-colors duration-500`}
        >
          <div className="absolute inset-3 rounded-full bg-gradient-to-tr from-white/0 to-white/25" />
        </div>
      </div>
      <p className="text-sm font-medium text-muted" aria-live="polite">
        {LABELS[status]}
      </p>
    </div>
  );
}
