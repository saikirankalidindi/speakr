export type ProviderId = "groq" | "openai" | "ollama" | "custom";

export interface Agent {
  id: string;
  name: string;
  description: string;
  systemPrompt: string;
  firstMessage: string;
  voice: string;
  provider: ProviderId;
  model: string;
  temperature: number;
  language: string;
  createdAt: number;
  updatedAt: number;
}

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface ProviderInfo {
  id: ProviderId;
  label: string;
  configured: boolean;
  defaultModel: string;
  models: string[];
  note?: string;
}

export interface TurnMetrics {
  /** user stopped speaking -> first LLM token */
  llmMs?: number;
  /** first LLM token -> first audio playing */
  ttsMs?: number;
  /** user stopped speaking -> first audio playing */
  totalMs?: number;
}

export interface TranscriptEntry {
  id: string;
  role: "user" | "assistant";
  text: string;
  interrupted?: boolean;
  metrics?: TurnMetrics;
}
