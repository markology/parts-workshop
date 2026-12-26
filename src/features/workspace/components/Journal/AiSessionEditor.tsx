"use client";

import { useMemo, useState } from "react";
import { useTheme } from "@/features/workspace/hooks/useTheme";
import {
  aiSessionContentText,
  appendAiSessionGuideTurn,
  appendAiSessionUserTurn,
  lastAiSessionMessage,
  parseAiSessionContent,
  serializeAiSessionContent,
  type AiSessionContent,
} from "@/features/workspace/utils/aiSessionJournal";
import { requestTensionSessionTurn } from "@/features/workspace/utils/aiPreferencesClient";
import type { TensionSessionSlice } from "@/features/workspace/utils/tensionSessionSlice";
import AiOptInGate from "./components/AiOptInGate";

interface AiSessionEditorProps {
  content: string | null;
  onContentChange: (data: { json: string; text: string }) => void;
  distractionFree?: boolean;
  tensionSlice: TensionSessionSlice;
  aiEnabled: boolean;
  prefsLoading: boolean;
  enablingAi: boolean;
  prefsError?: string | null;
  onEnableAi: () => void;
}

export default function AiSessionEditor({
  content,
  onContentChange,
  distractionFree = false,
  tensionSlice,
  aiEnabled,
  prefsLoading,
  enablingAi,
  prefsError = null,
  onEnableAi,
}: AiSessionEditorProps) {
  const theme = useTheme();
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [turnError, setTurnError] = useState<string | null>(null);

  const session = useMemo<AiSessionContent | null>(
    () => parseAiSessionContent(content),
    [content]
  );

  const persist = (next: AiSessionContent) => {
    onContentChange({
      json: serializeAiSessionContent(next),
      text: aiSessionContentText(next),
    });
  };

  const requestGuideReply = async (next: AiSessionContent) => {
    setSending(true);
    setTurnError(null);
    try {
      const result = await requestTensionSessionTurn({
        optionId: next.optionId,
        tensionTitle: tensionSlice.tensionTitle,
        parts: tensionSlice.parts,
        messages: next.messages.map((message) => ({
          role: message.role,
          text: message.text,
        })),
      });
      persist(appendAiSessionGuideTurn(next, result.reply));
    } catch {
      setTurnError("The guide could not reply. Your message is still here.");
    } finally {
      setSending(false);
    }
  };

  const handleSend = async () => {
    if (!session || sending || !aiEnabled) return;
    const last = lastAiSessionMessage(session);
    const retrying = last?.role === "user" && !draft.trim();
    const next = retrying
      ? session
      : appendAiSessionUserTurn(session, draft);
    if (next === session && !retrying) return;
    persist(next);
    if (!retrying) setDraft("");
    await requestGuideReply(next);
  };

  if (!session) {
    return (
      <div
        className="flex h-full items-center justify-center p-6 text-sm"
        style={{ color: theme.textMuted, backgroundColor: theme.card }}
      >
        This AI session could not be loaded.
      </div>
    );
  }

  if (prefsLoading) {
    return (
      <div
        className="flex h-full items-center justify-center p-6 text-sm"
        style={{ color: theme.textMuted, backgroundColor: theme.card }}
      >
        Checking AI settings…
      </div>
    );
  }

  if (!aiEnabled) {
    return (
      <div className="h-full" style={{ backgroundColor: theme.card }}>
        <AiOptInGate
          enabling={enablingAi}
          error={prefsError}
          onEnable={onEnableAi}
        />
      </div>
    );
  }

  const last = lastAiSessionMessage(session);
  const canRetry = last?.role === "user" && !sending;
  const canSend = Boolean(draft.trim()) || canRetry;

  return (
    <div
      className="flex h-full min-h-[420px] flex-col"
      style={{ backgroundColor: theme.card }}
    >
      {!distractionFree && (
        <div className="border-b px-5 py-4" style={{ borderColor: theme.border }}>
          <p
            className="text-[11px] font-semibold uppercase tracking-[0.28em]"
            style={{ color: theme.textMuted }}
          >
            AI session
          </p>
          <h3
            className="mt-1 text-lg font-semibold"
            style={{ color: theme.textPrimary }}
          >
            {session.title}
          </h3>
          <p className="mt-2 text-xs" style={{ color: theme.textMuted }}>
            Only this tension and these session messages are sent for a reply.
          </p>
        </div>
      )}

      <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
        {session.messages.map((message) => {
          const isGuide = message.role === "guide";
          return (
            <div key={message.id} className="space-y-1">
              <p
                className="text-[11px] font-semibold uppercase tracking-[0.22em]"
                style={{ color: theme.textMuted }}
              >
                {isGuide ? "Guide" : "You"}
              </p>
              <p
                className="whitespace-pre-wrap text-sm leading-relaxed"
                style={{
                  color: isGuide ? theme.textSecondary : theme.textPrimary,
                }}
              >
                {message.text}
              </p>
            </div>
          );
        })}
        {sending && (
          <p className="text-xs" style={{ color: theme.textMuted }}>
            Waiting for a reply…
          </p>
        )}
      </div>

      <div
        className="border-t px-5 py-4"
        style={{ borderColor: theme.border, backgroundColor: theme.card }}
      >
        <textarea
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              void handleSend();
            }
          }}
          placeholder="Write what comes up..."
          rows={3}
          disabled={sending}
          className="w-full resize-none rounded-lg border px-4 py-3 text-sm focus:outline-none"
          style={{
            borderColor: theme.border,
            backgroundColor: theme.surface,
            color: theme.textPrimary,
          }}
        />
        {turnError && (
          <p className="mt-2 text-xs" style={{ color: theme.textMuted }}>
            {turnError}
          </p>
        )}
        <div className="mt-3 flex justify-end">
          <button
            type="button"
            onClick={() => void handleSend()}
            disabled={!canSend || sending}
            className="rounded-full px-4 py-1.5 text-xs font-semibold shadow-sm disabled:opacity-50"
            style={{
              backgroundColor: canSend && !sending ? theme.info : theme.button,
              color: canSend && !sending ? "white" : theme.textMuted,
            }}
          >
            {sending ? "Sending…" : canRetry && !draft.trim() ? "Try again" : "Send"}
          </button>
        </div>
      </div>
    </div>
  );
}
