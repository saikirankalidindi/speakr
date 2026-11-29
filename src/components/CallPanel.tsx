"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Agent } from "@/lib/types";
import { useVoiceSession } from "@/lib/voice/use-voice-session";
import { Orb } from "./Orb";

export function CallPanel({ agent }: { agent: Agent }) {
  const { status, inCall, muted, transcript, interim, error, provider, session } = useVoiceSession(agent);
  const [draft, setDraft] = useState("");
  const scroller = useRef<HTMLDivElement>(null);
  const getLevels = useCallback(() => session.levels(), [session]);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [transcript, interim]);

  const connecting = status === "connecting";

  return (
    <div className="flex h-full flex-col rounded-2xl border border-border bg-panel">
      <div className="flex flex-col items-center gap-5 border-b border-border px-6 py-8">
        <Orb status={status} getLevels={getLevels} />
        <div className="flex items-center gap-2">
          {inCall ? (
            <>
              <button className="btn-ghost" onClick={() => session.toggleMute()} aria-pressed={muted}>
                {muted ? "Unmute" : "Mute"}
              </button>
              <button className="btn bg-danger text-white hover:brightness-110" onClick={() => session.stop()}>
                End call
              </button>
            </>
          ) : (
            <button className="btn-primary px-6" onClick={() => session.start()} disabled={connecting}>
              {connecting ? "Connecting…" : "Start call"}
            </button>
          )}
        </div>
        {error && <p className="max-w-sm text-center text-sm text-danger">{error}</p>}
      </div>

      <div ref={scroller} className="min-h-64 flex-1 space-y-3 overflow-y-auto px-5 py-4">
        {transcript.length === 0 && !interim && (
          <p className="pt-10 text-center text-sm text-muted">
            Start a call and talk, or type below. You can interrupt the agent at any time.
          </p>
        )}
        {transcript.map((e) => (
          <div key={e.id} className={`flex ${e.role === "user" ? "justify-end" : "justify-start"}`}>
            <div className="max-w-[85%]">
              <div
                className={`rounded-2xl px-3.5 py-2 text-sm leading-relaxed ${
                  e.role === "user" ? "rounded-br-md bg-accent text-white" : "rounded-bl-md bg-panel-2"
                }`}
              >
                {e.text}
                {e.interrupted && <span className="ml-1 text-xs text-muted">(interrupted)</span>}
              </div>
              {e.metrics?.llmMs !== undefined && (
                <p className="mt-1 font-mono text-[11px] text-muted">
                  LLM {e.metrics.llmMs}ms
                  {e.metrics.ttsMs !== undefined && ` · TTS ${e.metrics.ttsMs}ms`}
                  {e.metrics.totalMs !== undefined && ` · first audio ${e.metrics.totalMs}ms`}
                </p>
              )}
            </div>
          </div>
        ))}
        {interim && (
          <div className="flex justify-end">
            <div className="max-w-[85%] rounded-2xl rounded-br-md border border-dashed border-accent/60 px-3.5 py-2 text-sm text-muted">
              {interim}
            </div>
          </div>
        )}
      </div>

      <form
        className="flex gap-2 border-t border-border p-3"
        onSubmit={(e) => {
          e.preventDefault();
          session.sendText(draft);
          setDraft("");
        }}
      >
        <input
          className="field"
          placeholder="Type a message instead…"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          aria-label="Message"
        />
        <button className="btn-ghost" type="submit" disabled={!draft.trim()}>
          Send
        </button>
      </form>
      <div className="flex items-center justify-between px-4 pb-3 text-[11px] text-muted">
        <span className="font-mono">{provider ?? " "}</span>
        {transcript.length > 0 && (
          <button className="hover:text-text" onClick={() => session.clearTranscript()}>
            Clear
          </button>
        )}
      </div>
    </div>
  );
}
