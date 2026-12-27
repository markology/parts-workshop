"use client";

import { Sparkles } from "lucide-react";
import { useTheme } from "@/features/workspace/hooks/useTheme";

interface AiOptInGateProps {
  enabling?: boolean;
  error?: string | null;
  onEnable: () => void;
  onBack?: () => void;
}

export default function AiOptInGate({
  enabling = false,
  error = null,
  onEnable,
  onBack,
}: AiOptInGateProps) {
  const theme = useTheme();

  return (
    <div className="flex h-full items-center justify-center">
      <div className="w-full max-w-[560px] p-8">
        {onBack && (
          <p className="mb-4 text-xs" style={{ color: theme.textMuted }}>
            <button
              type="button"
              onClick={onBack}
              className="underline-offset-2 hover:underline"
              style={{ color: theme.textSecondary }}
            >
              New Entry
            </button>
            <span> / AI Session</span>
          </p>
        )}

        <div
          className="rounded-2xl p-6 shadow-[0_10px_15px_-3px_rgba(0,0,0,0.1),0_4px_6px_-2px_rgba(0,0,0,0.05)]"
          style={{ backgroundColor: "var(--theme-journal-mode-card-bg)" }}
        >
          <div className="flex items-start gap-4">
            <div className="p-3 rounded-xl bg-[image:var(--button-jazz-gradient)]">
              <Sparkles className="w-6 h-6 text-white" />
            </div>
            <div className="flex-1">
              <h3
                className="text-xl font-semibold mb-2"
                style={{ color: theme.textPrimary }}
              >
                AI is turned off
              </h3>
              <p
                className="text-sm leading-relaxed"
                style={{ color: theme.textSecondary }}
              >
                AI is turned off in Account settings. You can turn it back on
                whenever you want a guided session.
              </p>
              {error && (
                <p className="mt-3 text-sm" style={{ color: theme.textMuted }}>
                  {error}
                </p>
              )}
              <button
                type="button"
                onClick={onEnable}
                disabled={enabling}
                className="mt-5 rounded-full px-4 py-1.5 text-xs font-semibold shadow-sm disabled:opacity-50"
                style={{
                  backgroundColor: theme.info,
                  color: "white",
                }}
              >
                {enabling ? "Turning on…" : "Turn AI back on"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
