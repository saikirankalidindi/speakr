"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { createAgent, deleteAgent, useAgents } from "@/lib/agents-store";
import { useProviders } from "@/lib/use-providers";
import { VOICES } from "@/lib/voices";

export default function HomePage() {
  const agents = useAgents();
  const router = useRouter();
  const { providers, deepgram, loaded } = useProviders();
  const anyLlm = providers.some((p) => p.configured);

  return (
    <div className="space-y-8">
      <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Voice agents</h1>
          <p className="mt-2 max-w-xl text-muted">
            Design an agent, pick a voice and a model, and talk to it in real time. Speech runs on Deepgram; the brain
            can be Groq, OpenAI, or a local model through Ollama.
          </p>
        </div>
        <button
          className="btn-primary"
          onClick={() => {
            const a = createAgent();
            router.push(`/agents/${a.id}`);
          }}
        >
          + New agent
        </button>
      </section>

      {loaded && (!deepgram || !anyLlm) && (
        <div className="rounded-xl border border-danger/40 bg-danger/10 p-4 text-sm">
          <p className="font-medium">This deployment isn&apos;t fully configured.</p>
          <ul className="mt-1 list-inside list-disc text-muted">
            {!deepgram && <li>Set DEEPGRAM_API_KEY for speech-to-text and text-to-speech.</li>}
            {!anyLlm && <li>Set GROQ_API_KEY or OPENAI_API_KEY, or run Ollama locally.</li>}
          </ul>
        </div>
      )}

      {agents.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border p-10 text-center text-muted">
          No agents yet. Create one to get started.
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {agents.map((a) => {
            const voice = VOICES.find((v) => v.id === a.voice);
            const provider = providers.find((p) => p.id === a.provider);
            return (
              <li key={a.id} className="group relative rounded-xl border border-border bg-panel p-5 transition hover:border-accent/60">
                <Link href={`/agents/${a.id}`} className="absolute inset-0" aria-label={`Open ${a.name}`} />
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-accent/80 to-accent-2/80 text-sm font-semibold">
                      {a.name.slice(0, 1).toUpperCase()}
                    </span>
                    <div>
                      <h2 className="font-medium leading-tight">{a.name}</h2>
                      <p className="text-xs text-muted">
                        {voice?.name ?? a.voice} · {provider?.label ?? a.provider}
                      </p>
                    </div>
                  </div>
                  <button
                    className="relative z-[1] rounded-md px-2 py-1 text-xs text-muted opacity-0 transition hover:bg-panel-2 hover:text-danger group-hover:opacity-100 focus:opacity-100"
                    onClick={() => {
                      if (confirm(`Delete "${a.name}"?`)) deleteAgent(a.id);
                    }}
                  >
                    Delete
                  </button>
                </div>
                <p className="mt-3 line-clamp-2 text-sm text-muted">{a.description || a.systemPrompt}</p>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
