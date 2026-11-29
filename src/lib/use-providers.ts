"use client";

import { useEffect, useState } from "react";
import type { ProviderInfo } from "./types";

export interface ProviderStatus {
  providers: ProviderInfo[];
  deepgram: boolean;
  loaded: boolean;
}

let cached: ProviderStatus | null = null;

export function useProviders(): ProviderStatus {
  const [state, setState] = useState<ProviderStatus>(cached ?? { providers: [], deepgram: true, loaded: false });

  useEffect(() => {
    if (cached) return;
    fetch("/api/providers")
      .then((r) => r.json())
      .then((data: Omit<ProviderStatus, "loaded">) => {
        cached = { ...data, loaded: true };
        setState(cached);
      })
      .catch(() => setState((s) => ({ ...s, loaded: true })));
  }, []);

  return state;
}
