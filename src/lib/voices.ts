// Deepgram Aura-2 English voices. Full list: https://developers.deepgram.com/docs/tts-models
export interface Voice {
  id: string;
  name: string;
  gender: "feminine" | "masculine";
  accent: string;
  vibe: string;
}

export const VOICES: Voice[] = [
  { id: "aura-2-thalia-en", name: "Thalia", gender: "feminine", accent: "American", vibe: "Clear, confident, energetic" },
  { id: "aura-2-andromeda-en", name: "Andromeda", gender: "feminine", accent: "American", vibe: "Casual, expressive" },
  { id: "aura-2-helena-en", name: "Helena", gender: "feminine", accent: "American", vibe: "Caring, natural, friendly" },
  { id: "aura-2-asteria-en", name: "Asteria", gender: "feminine", accent: "American", vibe: "Clear, knowledgeable" },
  { id: "aura-2-luna-en", name: "Luna", gender: "feminine", accent: "American", vibe: "Friendly, natural" },
  { id: "aura-2-athena-en", name: "Athena", gender: "feminine", accent: "American", vibe: "Calm, smooth, professional" },
  { id: "aura-2-apollo-en", name: "Apollo", gender: "masculine", accent: "American", vibe: "Confident, casual" },
  { id: "aura-2-arcas-en", name: "Arcas", gender: "masculine", accent: "American", vibe: "Natural, smooth" },
  { id: "aura-2-orion-en", name: "Orion", gender: "masculine", accent: "American", vibe: "Approachable, calm" },
  { id: "aura-2-zeus-en", name: "Zeus", gender: "masculine", accent: "American", vibe: "Deep, trustworthy" },
];

export const DEFAULT_VOICE = VOICES[0].id;

export const isKnownVoice = (id: string) => VOICES.some((v) => v.id === id);
