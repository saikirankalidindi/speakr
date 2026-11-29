"use client";

import Link from "next/link";
import { use } from "react";
import { AgentEditor } from "@/components/AgentEditor";
import { CallPanel } from "@/components/CallPanel";
import { useAgent, useAgents } from "@/lib/agents-store";

export default function AgentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const agents = useAgents();
  const agent = useAgent(id);

  if (!agent) {
    return (
      <div className="py-20 text-center text-muted">
        {agents.length === 0 ? "Loading…" : "This agent doesn't exist in this browser."}{" "}
        <Link href="/" className="text-accent hover:underline">
          Back to agents
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <Link href="/" className="text-sm text-muted hover:text-text">
          ← All agents
        </Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">{agent.name}</h1>
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_420px]">
        <section className="rounded-2xl border border-border bg-panel p-5 sm:p-6">
          <AgentEditor agent={agent} />
        </section>
        <aside className="order-first lg:order-none lg:sticky lg:top-20 lg:h-[calc(100vh-7rem)]">
          <CallPanel agent={agent} />
        </aside>
      </div>
    </div>
  );
}
