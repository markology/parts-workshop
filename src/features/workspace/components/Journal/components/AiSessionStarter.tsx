"use client";

import { useState } from "react";
import { Sparkles } from "lucide-react";
import { useTheme } from "@/features/workspace/hooks/useTheme";
import {
  TENSION_AI_SESSION_OPTIONS,
  type TensionAiSessionOptionId,
} from "@/features/workspace/utils/aiSessionJournal";
import AiOptInGate from "./AiOptInGate";

interface AiSessionStarterProps {
  onBackToNewEntry: () => void;
  onSelectOption: (option: {
    optionId: TensionAiSessionOptionId;
    title: string;
  }) => void;
  onStartFreeform: (text: string) => boolean | Promise<boolean>;
  aiEnabled: boolean;
  prefsLoading: boolean;
  enablingAi: boolean;
  startingFreeform: boolean;
  prefsError?: string | null;
  turnError?: string | null;
  onEnableAi: () => void;
}

export default function AiSessionStarter({
  onBackToNewEntry,
  onSelectOption,
  onStartFreeform,
  aiEnabled,
  prefsLoading,
  enablingAi,
  startingFreeform,
  prefsError = null,
  turnError = null,
  onEnableAi,
}: AiSessionStarterProps) {
  const theme = useTheme();
  const [draft, setDraft] = useState("");

  const submitFreeform = async () => {
    const trimmed = draft.trim();
    if (!trimmed || startingFreeform) return;
    const started = await onStartFreeform(trimmed);
    if (started) setDraft("");
  };

  if (prefsLoading) {
    return (
      <div
        className="flex h-full items-center justify-center text-sm"
        style={{ color: theme.textMuted }}
      >
        Checking AI settings…
      </div>
    );
  }

  if (!aiEnabled) {
    return (
      <AiOptInGate
        enabling={enablingAi}
        error={prefsError}
        onEnable={onEnableAi}
        onBack={onBackToNewEntry}
      />
    );
  }

  return (
    <div className="flex h-full items-center justify-center">
      <div className="w-full max-w-[720px] p-8">
        <p className="mb-4 text-xs" style={{ color: theme.textMuted }}>
          <button
            type="button"
            onClick={onBackToNewEntry}
            className="underline-offset-2 hover:underline"
            style={{ color: theme.textSecondary }}
          >
            New Entry
          </button>
          <span> / AI Session</span>
        </p>

        <div className="mb-8">
          <h3 className="text-2xl font-bold mb-2 text-[var(--theme-text-primary)]">
            Start an AI session
          </h3>
          <p className="text-[var(--theme-text-secondary)]">
            Pick a direction for this tension, or just start typing.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {TENSION_AI_SESSION_OPTIONS.map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() =>
                onSelectOption({ optionId: option.id, title: option.title })
              }
              className="group relative p-6 rounded-2xl transition-all text-left bg-[var(--theme-journal-mode-card-bg)] hover:bg-[var(--theme-journal-mode-card-textthread-hover-bg)] shadow-[0_10px_15px_-3px_rgba(0,0,0,0.1),0_4px_6px_-2px_rgba(0,0,0,0.05)]"
            >
              <div className="flex items-start gap-4">
                <div className="p-3 rounded-xl transition bg-[image:var(--button-jazz-gradient)]">
                  <Sparkles className="w-6 h-6 text-white" />
                </div>
                <div className="flex-1">
                  <h4 className="text-lg font-semibold mb-1 text-[var(--theme-text-primary)]">
                    {option.title}
                  </h4>
                  <p className="text-sm text-[var(--theme-text-secondary)]">
                    {option.description}
                  </p>
                </div>
              </div>
            </button>
          ))}
        </div>

        <div className="mt-6">
          <div
            className="flex items-end gap-3 rounded-2xl border px-4 py-3"
            style={{
              borderColor: theme.border,
              backgroundColor: theme.surface,
            }}
          >
            <textarea
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  void submitFreeform();
                }
              }}
              placeholder="Or type what's alive right now..."
              rows={2}
              disabled={startingFreeform}
              className="min-h-[52px] flex-1 resize-none bg-transparent text-sm focus:outline-none"
              style={{ color: theme.textPrimary }}
            />
            <button
              type="button"
              onClick={() => void submitFreeform()}
              disabled={!draft.trim() || startingFreeform}
              className="rounded-full px-4 py-1.5 text-xs font-semibold shadow-sm disabled:opacity-50"
              style={{
                backgroundColor:
                  draft.trim() && !startingFreeform ? theme.info : theme.button,
                color:
                  draft.trim() && !startingFreeform ? "white" : theme.textMuted,
              }}
            >
              {startingFreeform ? "Sending…" : "Send"}
            </button>
          </div>
          {startingFreeform && (
            <p className="mt-2 text-xs" style={{ color: theme.textMuted }}>
              Waiting for a reply…
            </p>
          )}
          {turnError && (
            <p className="mt-2 text-xs" style={{ color: theme.textMuted }}>
              {turnError}
            </p>
          )}
          <p className="mt-2 text-xs" style={{ color: theme.textMuted }}>
            Encrypted and never used to train AI. Only this session is shared.
          </p>
        </div>
      </div>
    </div>
  );
}
