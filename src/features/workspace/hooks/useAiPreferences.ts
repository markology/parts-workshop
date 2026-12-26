"use client";

import { useCallback, useEffect, useState } from "react";
import {
  fetchAiPreferences,
  patchAiPreferences,
  type AiPreferences,
} from "@/features/workspace/utils/aiPreferencesClient";

export function useAiPreferences(enabled: boolean) {
  const [prefs, setPrefs] = useState<AiPreferences | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const next = await fetchAiPreferences();
      setPrefs(next);
    } catch {
      setPrefs({ aiEnabled: false, configuredProvider: "stub" });
      setError("Could not load AI settings.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    void reload();
  }, [enabled, reload]);

  const setAiEnabled = useCallback(async (aiEnabled: boolean) => {
    setSaving(true);
    setError(null);
    try {
      const next = await patchAiPreferences(aiEnabled);
      setPrefs((prev) => ({
        aiEnabled: next.aiEnabled,
        configuredProvider: prev?.configuredProvider ?? "stub",
      }));
      return next.aiEnabled;
    } catch {
      setError("Could not update AI settings.");
      return null;
    } finally {
      setSaving(false);
    }
  }, []);

  return {
    prefs,
    loading: enabled && (loading || prefs === null),
    saving,
    error,
    reload,
    setAiEnabled,
  };
}
