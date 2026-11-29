"use client";

import { useRef, useState } from "react";
import { updateAgent } from "@/lib/agents-store";
import type { Agent, ProviderId } from "@/lib/types";
import { useProviders } from "@/lib/use-providers";
import { VOICES } from "@/lib/voices";

const LANGUAGES = [
  { id: "en", label: "English" },
  { id: "multi", label: "Multilingual (auto)" },
  { id: "es", label: "Spanish" },
  { id: "fr", label: "French" },
  { id: "de", label: "German" },
  { id: "hi", label: "Hindi" },
];

export function AgentEditor({ agent }: { agent: Agent }) {
  const { providers } = useProviders();
  const provider = providers.find((p) => p.id === agent.provider);
  const set = (patch: Partial<Agent>) => updateAgent(agent.id, patch);
  const [previewing, setPreviewing] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  async function previewVoice() {
    setPreviewing(true);
    try {
      const voice = VOICES.find((v) => v.id === agent.voice);
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ voice: agent.voice, text: `Hi, I'm ${voice?.name ?? "your agent"}. This is how I sound.` }),
      });
      if (!res.ok) throw new Error();
      const url = URL.createObjectURL(await res.blob());
      audioRef.current?.pause();
      const audio = new Audio(url);
      audioRef.current = audio;
      audio.onended = () => URL.revokeObjectURL(url);
      await audio.play();
    } catch {
      // surfaced by the call panel when it matters; preview is best-effort
    } finally {
      setPreviewing(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="name">Name</label>
          <input id="name" className="field" value={agent.name} onChange={(e) => set({ name: e.target.value })} />
        </div>
        <div>
          <label className="label" htmlFor="desc">Description</label>
          <input
            id="desc"
            className="field"
            value={agent.description}
            placeholder="What this agent is for"
            onChange={(e) => set({ description: e.target.value })}
          />
        </div>
      </div>

      <div>
        <label className="label" htmlFor="prompt">System prompt</label>
        <textarea
          id="prompt"
          className="field min-h-36 resize-y font-mono text-[13px] leading-relaxed"
          value={agent.systemPrompt}
          onChange={(e) => set({ systemPrompt: e.target.value })}
        />
        <p className="mt-1 text-xs text-muted">Speakr adds voice rules automatically: short replies, no markdown.</p>
      </div>

      <div>
        <label className="label" htmlFor="first">First message</label>
        <input
          id="first"
          className="field"
          value={agent.firstMessage}
          placeholder="Leave empty to let the caller speak first"
          onChange={(e) => set({ firstMessage: e.target.value })}
        />
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="label mb-0">Voice</span>
          <button className="text-xs text-accent hover:underline disabled:opacity-50" onClick={previewVoice} disabled={previewing}>
            {previewing ? "Playing…" : "▶ Preview"}
          </button>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {VOICES.map((v) => (
            <button
              key={v.id}
              onClick={() => set({ voice: v.id })}
              className={`rounded-lg border px-3 py-2 text-left text-sm transition ${
                agent.voice === v.id ? "border-accent bg-accent/10" : "border-border bg-panel-2 hover:border-muted"
              }`}
            >
              <span className="block font-medium">{v.name}</span>
              <span className="block truncate text-xs text-muted">{v.vibe}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="provider">LLM provider</label>
          <select
            id="provider"
            className="field"
            value={agent.provider}
            onChange={(e) => set({ provider: e.target.value as ProviderId, model: "" })}
          >
            {(providers.length ? providers : [{ id: agent.provider, label: agent.provider, configured: true }]).map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
                {p.configured ? "" : " (not configured)"}
              </option>
            ))}
          </select>
          {provider && !provider.configured && (
            <p className="mt-1 text-xs text-danger">
              Not available in this deployment, so calls fall back to the first configured provider.
            </p>
          )}
          {provider?.note && provider.configured && <p className="mt-1 text-xs text-muted">{provider.note}</p>}
        </div>
        <div>
          <label className="label" htmlFor="model">Model</label>
          <input
            id="model"
            className="field font-mono text-[13px]"
            list="model-options"
            value={agent.model}
            placeholder={provider?.defaultModel || "default"}
            onChange={(e) => set({ model: e.target.value.trim() })}
          />
          <datalist id="model-options">
            {provider?.models.map((m) => <option key={m} value={m} />)}
          </datalist>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="temp">
            Temperature <span className="normal-case tracking-normal text-text">{agent.temperature.toFixed(1)}</span>
          </label>
          <input
            id="temp"
            type="range"
            min={0}
            max={1.5}
            step={0.1}
            value={agent.temperature}
            onChange={(e) => set({ temperature: Number(e.target.value) })}
            className="w-full accent-[var(--accent)]"
          />
        </div>
        <div>
          <label className="label" htmlFor="lang">Speech recognition language</label>
          <select id="lang" className="field" value={agent.language} onChange={(e) => set({ language: e.target.value })}>
            {LANGUAGES.map((l) => (
              <option key={l.id} value={l.id}>
                {l.label}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
}
