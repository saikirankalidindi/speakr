import "server-only";
import type { ProviderId, ProviderInfo } from "../types";

// Every provider here speaks the OpenAI Chat Completions protocol, so one
// streaming client covers Groq, OpenAI, Ollama, LM Studio, vLLM, Together, etc.

interface ProviderConfig {
  id: ProviderId;
  label: string;
  baseUrl: string | undefined;
  apiKey: string | undefined;
  /** true when the provider works without an API key (local servers) */
  keyless?: boolean;
  defaultModel: string;
  models: string[];
  note?: string;
}

function ollamaBaseUrl(): string | undefined {
  if (process.env.OLLAMA_BASE_URL) return process.env.OLLAMA_BASE_URL;
  // On a developer machine, assume Ollama's default port. On Vercel there is no localhost Ollama.
  if (process.env.NODE_ENV === "development" && !process.env.VERCEL) return "http://localhost:11434/v1";
  return undefined;
}

export function getProviders(): ProviderConfig[] {
  return [
    {
      id: "groq",
      label: "Groq",
      baseUrl: "https://api.groq.com/openai/v1",
      apiKey: process.env.GROQ_API_KEY,
      defaultModel: process.env.GROQ_MODEL || "llama-3.3-70b-versatile",
      models: ["llama-3.3-70b-versatile", "llama-3.1-8b-instant", "openai/gpt-oss-20b", "openai/gpt-oss-120b"],
      note: "Hosted, very low latency. Used for the public demo.",
    },
    {
      id: "openai",
      label: "OpenAI",
      baseUrl: process.env.OPENAI_BASE_URL || "https://api.openai.com/v1",
      apiKey: process.env.OPENAI_API_KEY,
      defaultModel: process.env.OPENAI_MODEL || "gpt-4o-mini",
      models: ["gpt-4o-mini", "gpt-4.1-mini", "gpt-4.1-nano"],
    },
    {
      id: "ollama",
      label: "Ollama (local)",
      baseUrl: ollamaBaseUrl(),
      apiKey: process.env.OLLAMA_API_KEY || "ollama",
      keyless: true,
      defaultModel: process.env.OLLAMA_MODEL || "llama3.2",
      models: ["llama3.2", "llama3.1:8b", "qwen2.5:7b", "mistral", "gemma3:4b"],
      note: "Runs on your machine. Only available when the app runs locally or OLLAMA_BASE_URL is set.",
    },
    {
      id: "custom",
      label: "Custom (OpenAI-compatible)",
      baseUrl: process.env.CUSTOM_LLM_BASE_URL,
      apiKey: process.env.CUSTOM_LLM_API_KEY || "none",
      keyless: true,
      defaultModel: process.env.CUSTOM_LLM_MODEL || "",
      models: process.env.CUSTOM_LLM_MODEL ? [process.env.CUSTOM_LLM_MODEL] : [],
      note: "LM Studio, vLLM, Together, OpenRouter, ... set CUSTOM_LLM_BASE_URL.",
    },
  ];
}

const isConfigured = (p: ProviderConfig) => Boolean(p.baseUrl && (p.keyless || p.apiKey));

export function listProviderInfo(): ProviderInfo[] {
  return getProviders().map((p) => ({
    id: p.id,
    label: p.label,
    configured: isConfigured(p),
    defaultModel: p.defaultModel,
    models: p.models,
    note: p.note,
  }));
}

export function resolveProvider(id: string): ProviderConfig | undefined {
  const p = getProviders().find((x) => x.id === id);
  return p && isConfigured(p) ? p : undefined;
}

/** First configured provider: lets agents fall back when their provider isn't set up in this deployment. */
export function fallbackProvider(): ProviderConfig | undefined {
  return getProviders().find(isConfigured);
}

export interface StreamChatOptions {
  provider: ProviderConfig;
  model: string;
  messages: { role: string; content: string }[];
  temperature: number;
  maxTokens: number;
  signal?: AbortSignal;
}

/**
 * Calls an OpenAI-compatible /chat/completions endpoint with stream=true and
 * returns a ReadableStream of plain text deltas.
 */
export async function streamChat(opts: StreamChatOptions): Promise<ReadableStream<Uint8Array>> {
  const { provider, model, messages, temperature, maxTokens, signal } = opts;
  const res = await fetch(`${provider.baseUrl!.replace(/\/$/, "")}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${provider.apiKey}`,
    },
    body: JSON.stringify({ model, messages, temperature, max_tokens: maxTokens, stream: true }),
    signal,
  });

  if (!res.ok || !res.body) {
    const detail = await res.text().catch(() => "");
    throw new LlmError(res.status, `${provider.label} returned ${res.status}: ${detail.slice(0, 300)}`);
  }

  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let buffer = "";

  return res.body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        buffer += decoder.decode(chunk, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data:")) continue;
          const data = trimmed.slice(5).trim();
          if (data === "[DONE]") continue;
          try {
            const json = JSON.parse(data);
            const delta: string | undefined = json.choices?.[0]?.delta?.content;
            if (delta) controller.enqueue(encoder.encode(delta));
          } catch {
            // partial or non-JSON keepalive line: ignore
          }
        }
      },
    }),
  );
}

export class LlmError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
