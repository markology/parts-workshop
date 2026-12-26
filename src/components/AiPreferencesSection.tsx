"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Loader2, Sparkles } from "lucide-react";
import {
  fetchAiPreferences,
  patchAiPreferences,
} from "@/features/workspace/utils/aiPreferencesClient";

export default function AiPreferencesSection() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [aiEnabled, setAiEnabled] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchAiPreferences()
      .then((prefs) => {
        if (!cancelled) setAiEnabled(prefs.aiEnabled);
      })
      .catch(() => {
        if (!cancelled) toast.error("Could not load AI settings.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleToggle = async () => {
    const next = !aiEnabled;
    setSaving(true);
    try {
      const result = await patchAiPreferences(next);
      setAiEnabled(result.aiEnabled);
      toast.success(result.aiEnabled ? "AI turned on" : "AI turned off");
    } catch {
      toast.error("Could not update AI settings.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#212529] p-6 shadow-sm">
      <div className="flex items-center gap-2">
        <Sparkles className="h-5 w-5 text-sky-500" />
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
            AI sessions
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            AI is off by default. When it is on, only the active tension and
            session text are sent for a reply.
          </p>
        </div>
      </div>

      <div className="mt-6 flex items-center justify-between gap-4 rounded-lg bg-slate-50 dark:bg-[#272b2f] px-4 py-3">
        <div>
          <p className="text-sm font-medium text-slate-900 dark:text-white">
            Enable AI
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {aiEnabled ? "On" : "Off"}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={aiEnabled}
          aria-label="Enable AI"
          onClick={() => void handleToggle()}
          disabled={loading || saving}
          className={`relative h-7 w-12 rounded-full transition disabled:cursor-not-allowed disabled:opacity-50 ${
            aiEnabled ? "bg-sky-500" : "bg-slate-300 dark:bg-slate-600"
          }`}
        >
          <span
            className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition ${
              aiEnabled ? "left-5" : "left-0.5"
            }`}
          />
        </button>
      </div>

      {(loading || saving) && (
        <p className="mt-3 inline-flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          {saving ? "Saving…" : "Loading…"}
        </p>
      )}
    </div>
  );
}
