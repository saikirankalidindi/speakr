import { rateLimit, tooMany } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_CHARS = 600;
const VOICE_RE = /^aura(-2)?-[a-z]+-[a-z]{2}$/;

// Proxies Deepgram Aura TTS and streams the MP3 straight back to the browser.
// The client calls this once per sentence so audio starts before the LLM has finished.
export async function POST(req: Request) {
  if (!rateLimit(req, "tts", 120, 60_000)) return tooMany();

  const key = process.env.DEEPGRAM_API_KEY;
  if (!key) return Response.json({ error: "DEEPGRAM_API_KEY is not set on the server." }, { status: 500 });

  let body: { text?: unknown; voice?: unknown };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const text = typeof body.text === "string" ? body.text.trim().slice(0, MAX_CHARS) : "";
  const voice = typeof body.voice === "string" && VOICE_RE.test(body.voice) ? body.voice : "aura-2-thalia-en";
  if (!text) return Response.json({ error: "text is required" }, { status: 400 });

  const url = new URL("https://api.deepgram.com/v1/speak");
  url.searchParams.set("model", voice);
  url.searchParams.set("encoding", "mp3");

  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Token ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
    signal: req.signal,
  });

  if (!res.ok || !res.body) {
    const detail = await res.text().catch(() => "");
    console.error("Deepgram TTS failed", res.status, detail);
    return Response.json({ error: `Deepgram TTS failed (${res.status}).` }, { status: 502 });
  }

  return new Response(res.body, {
    headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" },
  });
}
