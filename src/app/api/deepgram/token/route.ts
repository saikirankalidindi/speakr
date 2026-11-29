import { rateLimit, tooMany } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Mints a short-lived Deepgram JWT so the browser can open the streaming STT
// WebSocket directly. The long-lived DEEPGRAM_API_KEY never leaves the server.
// The token only has to be valid when the socket opens; the open stream keeps working after it expires.
export async function POST(req: Request) {
  if (!rateLimit(req, "dg-token", 20, 60_000)) return tooMany();

  const key = process.env.DEEPGRAM_API_KEY;
  if (!key) {
    return Response.json({ error: "DEEPGRAM_API_KEY is not set on the server." }, { status: 500 });
  }

  const res = await fetch("https://api.deepgram.com/v1/auth/grant", {
    method: "POST",
    headers: { Authorization: `Token ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ ttl_seconds: 30 }),
    cache: "no-store",
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    console.error("Deepgram token grant failed", res.status, detail);
    return Response.json(
      {
        error:
          res.status === 403
            ? "Deepgram refused to mint a token. The API key needs the Member role or higher."
            : `Deepgram token request failed (${res.status}).`,
      },
      { status: 502 },
    );
  }

  const { access_token, expires_in } = (await res.json()) as { access_token: string; expires_in: number };
  return Response.json({ token: access_token, expiresIn: expires_in }, { headers: { "Cache-Control": "no-store" } });
}
