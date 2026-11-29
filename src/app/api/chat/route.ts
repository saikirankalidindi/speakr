import { fallbackProvider, LlmError, resolveProvider, streamChat } from "@/lib/llm/providers";
import { rateLimit, tooMany } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_HISTORY = 24;
const MAX_MSG_CHARS = 2000;
const MAX_SYSTEM_CHARS = 4000;
const MODEL_RE = /^[\w.:/@-]{1,100}$/;

const VOICE_RULES =
  "\n\nYou are talking out loud on a live voice call. Reply in one to three short, natural sentences. " +
  "Never use markdown, bullet points, headings, emojis or URLs. Spell out numbers and symbols the way a person would say them.";

interface Body {
  provider?: string;
  model?: string;
  systemPrompt?: string;
  temperature?: number;
  messages?: { role?: string; content?: string }[];
}

export async function POST(req: Request) {
  if (!rateLimit(req, "chat", 40, 60_000)) return tooMany();

  let body: Body;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const requested = resolveProvider(body.provider ?? "");
  const provider = requested ?? fallbackProvider();
  if (!provider) {
    return Response.json(
      { error: "No LLM provider is configured. Set GROQ_API_KEY, OPENAI_API_KEY, or run Ollama locally." },
      { status: 500 },
    );
  }

  // Only honour the requested model when we're actually using the requested provider.
  const model =
    requested && body.model && MODEL_RE.test(body.model) ? body.model : provider.defaultModel;
  if (!model) return Response.json({ error: `No model set for ${provider.label}.` }, { status: 400 });

  const temperature = Math.min(Math.max(Number(body.temperature ?? 0.7) || 0.7, 0), 1.5);
  const history = (body.messages ?? [])
    .filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim())
    .slice(-MAX_HISTORY)
    .map((m) => ({ role: m.role!, content: m.content!.slice(0, MAX_MSG_CHARS) }));

  if (!history.length || history[history.length - 1].role !== "user") {
    return Response.json({ error: "The last message must be from the user." }, { status: 400 });
  }

  const system = (body.systemPrompt ?? "").slice(0, MAX_SYSTEM_CHARS) + VOICE_RULES;

  try {
    const stream = await streamChat({
      provider,
      model,
      temperature,
      maxTokens: 300,
      messages: [{ role: "system", content: system }, ...history],
      signal: req.signal,
    });
    return new Response(stream, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Speakr-Provider": provider.id,
        "X-Speakr-Model": model,
      },
    });
  } catch (err) {
    if (req.signal.aborted) return new Response(null, { status: 499 });
    const status = err instanceof LlmError ? err.status : 0;
    console.error("LLM request failed", err);
    const hint =
      provider.id === "ollama"
        ? " Is Ollama running (ollama serve) and is the model pulled?"
        : status === 401
          ? " Check the API key."
          : "";
    return Response.json({ error: `${provider.label} request failed.${hint}` }, { status: 502 });
  }
}
