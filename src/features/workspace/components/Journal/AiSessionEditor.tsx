"use client";

import { useMemo, useState } from "react";
import { useTheme } from "@/features/workspace/hooks/useTheme";
import {
  appendAiSessionTurn,
  parseAiSessionContent,
  serializeAiSessionContent,
  aiSessionContentText,
  type AiSessionContent,
} from "@/features/workspace/utils/aiSessionJournal";

interface AiSessionEditorProps {
  content: string | null;
  onContentChange: (data: { json: string; text: string }) => void;
  distractionFree?: boolean;
}

export default function AiSessionEditor({
  content,
  onContentChange,
  distractionFree = false,
}: AiSessionEditorProps) {
  const theme = useTheme();
  const [draft, setDraft] = useState("");

  const session = useMemo<AiSessionContent | null>(
    () => parseAiSessionContent(content),
    [content]
  );

  const handleSend = () => {
    if (!session) return;
    const next = appendAiSessionTurn(session, draft);
    if (next === session) return;
    onContentChange({
      json: serializeAiSessionContent(next),
      text: aiSessionContentText(next),
    });
    setDraft("");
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
            Stubbed session. No AI provider is connected yet.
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
              handleSend();
            }
          }}
          placeholder="Write what comes up..."
          rows={3}
          className="w-full resize-none rounded-lg border px-4 py-3 text-sm focus:outline-none"
          style={{
            borderColor: theme.border,
            backgroundColor: theme.surface,
            color: theme.textPrimary,
          }}
        />
        <div className="mt-3 flex justify-end">
          <button
            type="button"
            onClick={handleSend}
            disabled={!draft.trim()}
            className="rounded-full px-4 py-1.5 text-xs font-semibold shadow-sm disabled:opacity-50"
            style={{
              backgroundColor: draft.trim() ? theme.info : theme.button,
              color: draft.trim() ? "white" : theme.textMuted,
            }}
          >
            Send
          </button>
        </div>
      </div>
    </div>
  );
}
