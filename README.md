# Speakr

**Build and talk to real-time voice agents in the browser.** Create an agent, give it a personality, a voice and a model, then hold a natural spoken conversation with it, interruptions included.

Speech runs on [Deepgram](https://deepgram.com) (Nova-3 streaming STT, Aura-2 TTS). The LLM is pluggable: Groq or OpenAI in the cloud, or a fully local model through [Ollama](https://ollama.com).

## Features

- **Agent builder**: name, system prompt, opening line, voice, provider, model, temperature, recognition language. Three starter agents included.
- **Live voice calls**: streaming speech-to-text, end-of-turn detection, streaming LLM, sentence-by-sentence TTS.
- **Barge-in**: start talking while the agent is speaking and it stops, cancels the in-flight LLM request and listens.
- **Any LLM**: one OpenAI-compatible client covers Groq, OpenAI, Ollama, LM Studio, vLLM, OpenRouter and friends.
- **Latency readout**: every reply shows time to first token, TTS time, and time from end of speech to first audio.
- **Text fallback**: type instead of talking, same pipeline and voice.
- **Keys stay on the server**: the browser only ever gets a 30-second Deepgram token.

## Architecture

```mermaid
sequenceDiagram
    participant B as Browser
    participant API as Next.js API routes (Vercel)
    participant DG as Deepgram
    participant LLM as LLM (Groq / OpenAI / Ollama)

    B->>API: POST /api/deepgram/token
    API->>DG: /v1/auth/grant (server API key)
    DG-->>API: 30s JWT
    API-->>B: token
    B->>DG: WebSocket /v1/listen (bearer token), 16 kHz PCM from AudioWorklet
    DG-->>B: interim + final transcripts, UtteranceEnd
    B->>API: POST /api/chat (history + agent config)
    API->>LLM: /chat/completions stream=true
    LLM-->>API: SSE deltas
    API-->>B: plain-text stream
    loop each complete sentence
        B->>API: POST /api/tts
        API->>DG: /v1/speak (Aura-2)
        DG-->>B: MP3 (streamed through)
    end
    B->>B: ordered playback, barge-in cancels everything
```

Why it's built this way:

- **Browser talks to Deepgram directly.** Vercel functions can't hold a long-lived WebSocket, and relaying audio through a server adds latency anyway. A server route mints a short-lived token so the real API key never reaches the client.
- **Raw PCM, not MediaRecorder.** An AudioWorklet (`public/pcm-worklet.js`) downsamples the mic to 16 kHz `linear16`. This behaves identically in Chrome, Firefox and Safari, where MediaRecorder containers differ.
- **Sentence-level TTS.** The LLM stream is cut into sentences (`src/lib/voice/sentence-splitter.ts`) and each one is synthesized as soon as it's complete, so the agent starts talking while the model is still writing. Clips are fetched in parallel but played strictly in order (`src/lib/voice/audio-player.ts`).
- **One protocol for every LLM.** Groq, OpenAI and Ollama all expose `/v1/chat/completions`, so adding a provider is a few lines in `src/lib/llm/providers.ts`.
- **No database.** Agents are stored in `localStorage`, which keeps the demo free to host. Swap `src/lib/agents-store.ts` for a real backend to make agents shareable.

```
src/
  app/
    page.tsx                  agent list
    agents/[id]/page.tsx      editor + call panel
    api/deepgram/token        mints browser STT tokens
    api/chat                  streaming LLM proxy
    api/tts                   Deepgram Aura proxy
    api/providers             which LLMs this deployment can use
  lib/
    voice/voice-session.ts    the real-time loop (framework-agnostic)
    voice/audio-player.ts     ordered, interruptible playback
    voice/sentence-splitter.ts
    llm/providers.ts          provider registry + OpenAI-compatible streaming client
public/pcm-worklet.js         mic -> 16 kHz PCM
```

## Run it locally

Requirements: Node 20+, a [Deepgram API key](https://console.deepgram.com) (free credit on sign-up), and either a Groq key or Ollama.

```bash
git clone https://github.com/saikirankalidindi/speakr
cd speakr
npm install
cp .env.example .env.local   # then fill in DEEPGRAM_API_KEY and an LLM
npm run dev
```

Open http://localhost:3000, pick an agent, press **Start call** and allow the microphone. Use headphones for the best barge-in experience; echo cancellation helps but isn't perfect on speakers.

### Fully local LLM with Ollama

```bash
# install from https://ollama.com, then:
ollama pull llama3.2
ollama serve            # usually already running as a background service
npm run dev
```

In the agent editor choose **Ollama (local)** and optionally type a model name (`llama3.2`, `qwen2.5:7b`, `mistral`...). In `npm run dev` Speakr looks for Ollama at `http://localhost:11434/v1` automatically; for `npm start` or another host, set `OLLAMA_BASE_URL`. Speech still goes through Deepgram.

Small models (3B to 8B) keep the conversation snappy. Larger ones work but the first-token latency shows up in the readout.

LM Studio, vLLM or llama.cpp's server work the same way through `CUSTOM_LLM_BASE_URL`.

## Deploy to Vercel

1. Import the repo at [vercel.com/new](https://vercel.com/new). The Next.js defaults are correct.
2. Add environment variables: `DEEPGRAM_API_KEY` and `GROQ_API_KEY` (or `OPENAI_API_KEY`).
3. Deploy.

Ollama isn't reachable from Vercel (it runs on your machine), so in production it shows as "not configured" and agents set to it fall back to the first configured provider. You can point `OLLAMA_BASE_URL` at a publicly reachable Ollama if you really want to.

**Protect your credits.** The demo is public, so anyone can spend your Deepgram and LLM quota. The API routes cap input sizes and apply a best-effort per-IP rate limit, but that limit is per serverless instance. For a demo you share widely, also add a rate-limit rule in the Vercel Firewall and set a usage cap in the Deepgram and Groq consoles.

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `DEEPGRAM_API_KEY` | yes | STT + TTS. Needs Member role or higher to mint tokens. |
| `GROQ_API_KEY` | one LLM | Groq provider. `GROQ_MODEL` overrides the default model. |
| `OPENAI_API_KEY` | one LLM | OpenAI provider. `OPENAI_MODEL`, `OPENAI_BASE_URL` optional. |
| `OLLAMA_BASE_URL` | no | Ollama endpoint. Defaults to localhost in `npm run dev`. `OLLAMA_MODEL` optional. |
| `CUSTOM_LLM_BASE_URL` | no | Any OpenAI-compatible server. `CUSTOM_LLM_API_KEY`, `CUSTOM_LLM_MODEL` optional. |

## Roadmap

- Persist agents in a database and share them by link
- Tool calling (look up an order, book a meeting) during calls
- Knowledge base / RAG per agent
- Call recordings and analytics
- Phone numbers via Twilio media streams

## Tech

Next.js 15 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · Deepgram Nova-3 and Aura-2 · Web Audio API (AudioWorklet)
