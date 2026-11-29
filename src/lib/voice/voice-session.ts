import type { Agent, TranscriptEntry } from "../types";
import { AudioPlayer } from "./audio-player";
import { cleanForSpeech, SentenceSplitter } from "./sentence-splitter";

export type SessionStatus = "idle" | "connecting" | "listening" | "thinking" | "speaking";

export interface SessionSnapshot {
  status: SessionStatus;
  inCall: boolean;
  muted: boolean;
  transcript: TranscriptEntry[];
  interim: string;
  error: string | null;
  provider: string | null;
}

interface DeepgramResult {
  type: "Results";
  is_final?: boolean;
  speech_final?: boolean;
  channel?: { alternatives?: { transcript?: string }[] };
}

const uid = () => Math.random().toString(36).slice(2, 10);

/**
 * The whole real-time loop, independent of React:
 *
 *   mic -> AudioWorklet (16 kHz PCM) -> Deepgram WebSocket (STT, browser-direct)
 *       -> end of utterance -> /api/chat (streaming LLM)
 *       -> sentence splitter -> /api/tts per sentence -> ordered playback
 *
 * Speaking over the agent (barge-in) stops playback and aborts the LLM request.
 */
export class VoiceSession {
  private snapshot: SessionSnapshot = {
    status: "idle",
    inCall: false,
    muted: false,
    transcript: [],
    interim: "",
    error: null,
    provider: null,
  };
  private listeners = new Set<() => void>();

  private player: AudioPlayer | null = null;
  private ws: WebSocket | null = null;
  private micStream: MediaStream | null = null;
  private micCtx: AudioContext | null = null;
  private micLevel = 0;
  private finalBuffer = "";
  private llmAbort: AbortController | null = null;
  private llmBusy = false;
  private turnStartedAt = 0;
  private firstTokenAt = 0;
  private metricsEntryId: string | null = null;
  private stopping = false;

  constructor(private getAgent: () => Agent) {}

  // ---- store plumbing (useSyncExternalStore) ----
  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };
  getSnapshot = () => this.snapshot;
  private set(patch: Partial<SessionSnapshot>) {
    this.snapshot = { ...this.snapshot, ...patch };
    this.listeners.forEach((l) => l());
  }
  private refreshStatus() {
    if (!this.snapshot.inCall && this.snapshot.status === "connecting") return;
    const status: SessionStatus = this.player?.speaking
      ? "speaking"
      : this.llmBusy
        ? "thinking"
        : this.snapshot.inCall
          ? "listening"
          : "idle";
    if (status !== this.snapshot.status) this.set({ status });
  }
  private patchEntry(id: string, patch: Partial<TranscriptEntry>) {
    this.set({ transcript: this.snapshot.transcript.map((e) => (e.id === id ? { ...e, ...patch } : e)) });
  }

  levels() {
    return { mic: this.snapshot.muted ? 0 : this.micLevel, out: this.player?.level() ?? 0 };
  }

  private ensurePlayer() {
    if (!this.player) {
      this.player = new AudioPlayer();
      this.player.onStart = () => {
        if (this.metricsEntryId && this.turnStartedAt) {
          const t = performance.now();
          const entry = this.snapshot.transcript.find((e) => e.id === this.metricsEntryId);
          this.patchEntry(this.metricsEntryId, {
            metrics: {
              ...entry?.metrics,
              ttsMs: this.firstTokenAt ? Math.round(t - this.firstTokenAt) : undefined,
              totalMs: Math.round(t - this.turnStartedAt),
            },
          });
          this.metricsEntryId = null;
        }
        this.refreshStatus();
      };
      this.player.onIdle = () => this.refreshStatus();
    }
    void this.player.resume();
    return this.player;
  }

  // ---- call lifecycle ----
  async start() {
    if (this.snapshot.inCall || this.snapshot.status === "connecting") return;
    this.stopping = false;
    this.set({ status: "connecting", error: null, interim: "" });
    // Create the output AudioContext inside the click handler so autoplay policies allow it.
    this.ensurePlayer();

    try {
      const micPromise = navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
      });
      const tokenPromise = fetch("/api/deepgram/token", { method: "POST" }).then(async (r) => {
        const data = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(data.error || `Token request failed (${r.status})`);
        return data.token as string;
      });
      const [mic, token] = await Promise.all([micPromise, tokenPromise]);
      if (this.stopping) {
        mic.getTracks().forEach((t) => t.stop());
        return;
      }
      this.micStream = mic;

      const agent = this.getAgent();
      const params = new URLSearchParams({
        model: "nova-3",
        language: agent.language || "en",
        encoding: "linear16",
        sample_rate: "16000",
        channels: "1",
        interim_results: "true",
        smart_format: "true",
        endpointing: "300",
        utterance_end_ms: "1000",
        vad_events: "true",
      });
      const ws = new WebSocket(`wss://api.deepgram.com/v1/listen?${params}`, ["bearer", token]);
      ws.binaryType = "arraybuffer";
      this.ws = ws;

      await new Promise<void>((resolve, reject) => {
        ws.onopen = () => resolve();
        ws.onerror = () => reject(new Error("Could not connect to Deepgram."));
      });
      ws.onmessage = (ev) => this.onDeepgramMessage(ev);
      ws.onclose = (ev) => {
        if (!this.stopping) {
          this.set({ error: `Speech connection closed${ev.reason ? `: ${ev.reason}` : ""}.` });
          void this.stop();
        }
      };

      await this.startMicPipeline(mic, ws);
      this.set({ inCall: true });
      this.refreshStatus();

      if (agent.firstMessage.trim()) this.speakScripted(agent.firstMessage.trim());
    } catch (err) {
      const message =
        err instanceof DOMException && err.name === "NotAllowedError"
          ? "Microphone access was blocked. Allow it in the browser and try again."
          : err instanceof Error
            ? err.message
            : "Could not start the call.";
      await this.stop();
      this.set({ error: message });
    }
  }

  private async startMicPipeline(stream: MediaStream, ws: WebSocket) {
    const ctx = new AudioContext();
    this.micCtx = ctx;
    await ctx.audioWorklet.addModule("/pcm-worklet.js");
    const source = ctx.createMediaStreamSource(stream);
    const node = new AudioWorkletNode(ctx, "pcm-worklet");
    // Keep the node in a rendered graph (some browsers won't pull disconnected nodes), but silent.
    const sink = ctx.createGain();
    sink.gain.value = 0;
    source.connect(node).connect(sink).connect(ctx.destination);
    node.port.onmessage = (e: MessageEvent<{ pcm: ArrayBuffer; level: number }>) => {
      this.micLevel = Math.min(1, e.data.level * 4);
      if (ws.readyState !== WebSocket.OPEN) return;
      // When muted, send silence so Deepgram keeps the stream open without hearing anything.
      ws.send(this.snapshot.muted ? new ArrayBuffer(e.data.pcm.byteLength) : e.data.pcm);
    };
  }

  async stop() {
    this.stopping = true;
    this.abortResponse();
    if (this.ws) {
      try {
        if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ type: "CloseStream" }));
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.micStream?.getTracks().forEach((t) => t.stop());
    this.micStream = null;
    await this.micCtx?.close().catch(() => {});
    this.micCtx = null;
    this.micLevel = 0;
    this.player?.stop();
    this.finalBuffer = "";
    this.set({ inCall: false, status: "idle", interim: "" });
  }

  async dispose() {
    await this.stop();
    await this.player?.close();
    this.player = null;
  }

  toggleMute() {
    this.set({ muted: !this.snapshot.muted });
  }

  clearTranscript() {
    this.abortResponse();
    this.set({ transcript: [], interim: "", error: null });
  }

  /** Type instead of talking. Works in or out of a call. */
  sendText(text: string) {
    const clean = text.trim();
    if (!clean) return;
    this.ensurePlayer();
    this.commitUserTurn(clean);
  }

  // ---- STT handling ----
  private onDeepgramMessage(ev: MessageEvent) {
    if (typeof ev.data !== "string") return;
    let msg: { type?: string };
    try {
      msg = JSON.parse(ev.data);
    } catch {
      return;
    }

    if (msg.type === "Results") {
      const r = msg as DeepgramResult;
      const text = r.channel?.alternatives?.[0]?.transcript?.trim() ?? "";
      if (text) this.maybeBargeIn(text);

      if (r.is_final) {
        if (text) this.finalBuffer = `${this.finalBuffer} ${text}`.trim();
        this.set({ interim: this.finalBuffer });
        if (r.speech_final) this.flushUtterance();
      } else {
        this.set({ interim: `${this.finalBuffer} ${text}`.trim() });
      }
    } else if (msg.type === "UtteranceEnd") {
      this.flushUtterance();
    }
  }

  private maybeBargeIn(text: string) {
    // Require a couple of words so a cough or echo leaking past echo cancellation doesn't cut the agent off.
    const busy = this.player?.speaking || this.llmBusy;
    if (busy && text.split(/\s+/).length >= 2) this.abortResponse(true);
  }

  private flushUtterance() {
    const text = this.finalBuffer.trim();
    this.finalBuffer = "";
    this.set({ interim: "" });
    if (text) this.commitUserTurn(text);
  }

  // ---- LLM + TTS ----
  private commitUserTurn(text: string) {
    this.abortResponse(true);
    this.set({
      transcript: [...this.snapshot.transcript, { id: uid(), role: "user", text }],
      error: null,
    });
    void this.respond();
  }

  private abortResponse(markInterrupted = false) {
    const wasBusy = this.llmBusy || this.player?.speaking;
    this.llmAbort?.abort();
    this.llmAbort = null;
    this.llmBusy = false;
    this.player?.stop();
    this.metricsEntryId = null;
    if (markInterrupted && wasBusy) {
      const last = this.snapshot.transcript[this.snapshot.transcript.length - 1];
      if (last?.role === "assistant") this.patchEntry(last.id, { interrupted: true });
    }
    this.refreshStatus();
  }

  private fetchTts(text: string, signal: AbortSignal): Promise<ArrayBuffer> {
    return fetch("/api/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, voice: this.getAgent().voice }),
      signal,
    }).then(async (r) => {
      if (!r.ok) {
        const data = await r.json().catch(() => ({}));
        const message = data.error || `TTS failed (${r.status})`;
        this.set({ error: message });
        throw new Error(message);
      }
      return r.arrayBuffer();
    });
  }

  private speakScripted(text: string) {
    const entryId = uid();
    this.set({ transcript: [...this.snapshot.transcript, { id: entryId, role: "assistant", text }] });
    const controller = new AbortController();
    this.llmAbort = controller;
    this.ensurePlayer().enqueue(this.fetchTts(text, controller.signal));
    this.refreshStatus();
  }

  private async respond() {
    const agent = this.getAgent();
    const controller = new AbortController();
    this.llmAbort = controller;
    this.llmBusy = true;
    this.turnStartedAt = performance.now();
    this.firstTokenAt = 0;
    this.refreshStatus();

    const history = this.snapshot.transcript
      .filter((e) => e.text.trim())
      .map((e) => ({ role: e.role, content: e.text }));

    const entryId = uid();
    this.metricsEntryId = entryId;
    let text = "";
    let added = false;
    const splitter = new SentenceSplitter();
    const player = this.ensurePlayer();
    const speak = (chunk: string) => {
      const spoken = cleanForSpeech(chunk);
      if (spoken) player.enqueue(this.fetchTts(spoken, controller.signal));
    };

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: agent.provider,
          model: agent.model,
          systemPrompt: agent.systemPrompt,
          temperature: agent.temperature,
          messages: history,
        }),
        signal: controller.signal,
      });
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `Chat request failed (${res.status})`);
      }
      this.set({ provider: `${res.headers.get("X-Speakr-Provider")} · ${res.headers.get("X-Speakr-Model")}` });

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const delta = decoder.decode(value, { stream: true });
        if (!delta) continue;
        if (!this.firstTokenAt) {
          this.firstTokenAt = performance.now();
        }
        text += delta;
        if (!added) {
          added = true;
          this.set({
            transcript: [
              ...this.snapshot.transcript,
              {
                id: entryId,
                role: "assistant",
                text,
                metrics: { llmMs: Math.round(this.firstTokenAt - this.turnStartedAt) },
              },
            ],
          });
        } else {
          this.patchEntry(entryId, { text });
        }
        splitter.push(delta).forEach(speak);
      }
      splitter.flush().forEach(speak);
    } catch (err) {
      if (controller.signal.aborted) return;
      this.set({ error: err instanceof Error ? err.message : "Something went wrong." });
    } finally {
      if (this.llmAbort === controller) {
        this.llmBusy = false;
        this.refreshStatus();
      }
    }
  }
}
