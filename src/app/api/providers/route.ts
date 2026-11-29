import { listProviderInfo } from "@/lib/llm/providers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Tells the UI which LLM providers this deployment can use (never returns keys).
export function GET() {
  return Response.json({
    providers: listProviderInfo(),
    deepgram: Boolean(process.env.DEEPGRAM_API_KEY),
  });
}
