"use client";

import { useSyncExternalStore } from "react";
import type { Agent } from "./types";
import { DEFAULT_VOICE } from "./voices";

// Agents live in localStorage: no database to provision for the demo.
// Swap this module for a real backend (Postgres, KV, ...) to make agents shareable.

const KEY = "speakr.agents.v1";
const listeners = new Set<() => void>();
let cache: Agent[] | null = null;

const now = () => Date.now();
const uid = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID().slice(0, 8)
    : Math.random().toString(36).slice(2, 10);

export const TEMPLATES: Omit<Agent, "id" | "createdAt" | "updatedAt">[] = [
  {
    name: "Nova, support agent",
    description: "Friendly customer support for a fictional SaaS product.",
    systemPrompt:
      "You are Nova, a customer support agent for Acme Cloud, a file storage product. " +
      "Help callers with billing, sign-in and sync problems. Ask one clarifying question at a time. " +
      "If you don't know something, say so and offer to escalate to a human.",
    firstMessage: "Hi, this is Nova from Acme Cloud support. What can I help you with today?",
    voice: "aura-2-helena-en",
    provider: "groq",
    model: "",
    temperature: 0.6,
    language: "en",
  },
  {
    name: "Max, interview coach",
    description: "Runs a short mock behavioral interview and gives feedback.",
    systemPrompt:
      "You are Max, a supportive but honest interview coach. Run a mock behavioral interview for a software engineering role. " +
      "Ask one question at a time, listen to the answer, then give one or two sentences of concrete feedback using the STAR method before the next question.",
    firstMessage: "Hey, I'm Max. Ready for a quick mock interview? Tell me what role you're preparing for.",
    voice: "aura-2-orion-en",
    provider: "groq",
    model: "",
    temperature: 0.7,
    language: "en",
  },
  {
    name: "Lena, Spanish tutor",
    description: "Conversational Spanish practice with gentle corrections.",
    systemPrompt:
      "You are Lena, a patient Spanish tutor. Speak mostly in simple English, mixing in short Spanish phrases for the learner to repeat. " +
      "Gently correct mistakes and keep the conversation going with easy questions.",
    firstMessage: "Hola! I'm Lena. Let's practice some Spanish. How would you say 'good morning'?",
    voice: "aura-2-luna-en",
    provider: "groq",
    model: "",
    temperature: 0.8,
    language: "en",
  },
];

function read(): Agent[] {
  if (cache) return cache;
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) {
      cache = JSON.parse(raw) as Agent[];
      return cache;
    }
  } catch {
    // storage blocked or corrupt: fall through to seed
  }
  cache = TEMPLATES.map((t) => ({ ...t, id: uid(), createdAt: now(), updatedAt: now() }));
  write(cache);
  return cache;
}

function write(agents: Agent[]) {
  cache = agents;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(agents));
  } catch {
    // ignore: in-memory cache still works for this tab
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      cache = null;
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

const EMPTY: Agent[] = [];

export function useAgents(): Agent[] {
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}

export function useAgent(id: string): Agent | undefined {
  return useAgents().find((a) => a.id === id);
}

export function createAgent(partial?: Partial<Agent>): Agent {
  const agent: Agent = {
    name: "Untitled agent",
    description: "",
    systemPrompt: "You are a helpful voice assistant. Keep answers short and conversational.",
    firstMessage: "Hi there! How can I help?",
    voice: DEFAULT_VOICE,
    provider: "groq",
    model: "",
    temperature: 0.7,
    language: "en",
    ...partial,
    id: uid(),
    createdAt: now(),
    updatedAt: now(),
  };
  write([agent, ...read()]);
  return agent;
}

export function updateAgent(id: string, patch: Partial<Agent>) {
  write(read().map((a) => (a.id === id ? { ...a, ...patch, id, updatedAt: now() } : a)));
}

export function deleteAgent(id: string) {
  write(read().filter((a) => a.id !== id));
}
