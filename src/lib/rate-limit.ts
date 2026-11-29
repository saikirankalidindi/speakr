import "server-only";

// Best-effort, per-instance sliding window limiter. Serverless instances don't
// share memory, so this slows down casual abuse of a public demo but is not a
// hard guarantee. For real protection add a Vercel Firewall rate-limit rule or
// back this with Upstash Redis / Vercel KV.

const hits = new Map<string, number[]>();

export function rateLimit(req: Request, bucket: string, limit: number, windowMs: number): boolean {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "anonymous";
  const key = `${bucket}:${ip}`;
  const t = Date.now();
  const recent = (hits.get(key) ?? []).filter((ts) => t - ts < windowMs);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return false;
  }
  recent.push(t);
  hits.set(key, recent);
  if (hits.size > 5000) hits.clear();
  return true;
}

export const tooMany = () =>
  Response.json({ error: "Too many requests. Slow down a little and try again." }, { status: 429 });
