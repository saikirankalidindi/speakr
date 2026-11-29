"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Agent } from "../types";
import { VoiceSession, type SessionSnapshot } from "./voice-session";

const SERVER_SNAPSHOT: SessionSnapshot = {
  status: "idle",
  inCall: false,
  muted: false,
  transcript: [],
  interim: "",
  error: null,
  provider: null,
};

export function useVoiceSession(agent: Agent) {
  const agentRef = useRef(agent);
  agentRef.current = agent;

  const [session] = useState(() => new VoiceSession(() => agentRef.current));
  const state = useSyncExternalStore(session.subscribe, session.getSnapshot, () => SERVER_SNAPSHOT);

  useEffect(() => () => void session.dispose(), [session]);

  return { ...state, session };
}
