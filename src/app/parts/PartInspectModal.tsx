"use client";

import { useState, type ReactNode } from "react";
import type { DecryptedPartsBankEntry } from "@/lib/partsBank";
import { isActiveBankStatus } from "@/lib/partsBank";
import PartMoodCard from "./PartMoodCard";
import {
  MOOD_KEYS,
  MOOD_THEME,
  moodThemeFor,
  partImageSrc,
  partRoleLabel,
  resolveMoodKey,
} from "./moodThemes";
import "./partsCards.css";

type Props = {
  entry: DecryptedPartsBankEntry;
  selected: boolean;
  busy: boolean;
  flipped: boolean;
  onFlip: () => void;
  onClose: () => void;
  onOpenFocus: () => void;
  onToggleWorkspace: () => void;
  onTogglePin: () => void;
  onArchive: () => void;
  onRestore: () => void;
  onPermanentDelete: () => void;
  onSaveMood: (input: { moodTheme: string; imageUrl: string }) => Promise<void>;
  onOpenRole: () => void;
  onOpenSplit: () => void;
  roleForm: ReactNode;
  splitForm: ReactNode;
};

function impressionCount(entry: DecryptedPartsBankEntry): number {
  return [
    entry.Emotions,
    entry.Thoughts,
    entry.Sensations,
    entry.Behaviors,
    entry.Others,
  ].reduce<number>(
    (sum, bucket) => sum + (Array.isArray(bucket) ? bucket.length : 0),
    0
  );
}

function previewList(values: string[] | undefined, empty: string): string {
  const items = (values ?? []).filter(Boolean);
  return items.length > 0 ? items.slice(0, 3).join(", ") : empty;
}

export default function PartInspectModal({
  entry,
  selected,
  busy,
  flipped,
  onFlip,
  onClose,
  onOpenFocus,
  onToggleWorkspace,
  onTogglePin,
  onArchive,
  onRestore,
  onPermanentDelete,
  onSaveMood,
  onOpenRole,
  onOpenSplit,
  roleForm,
  splitForm,
}: Props) {
  const role = partRoleLabel(entry);
  const theme = moodThemeFor(entry.partId, entry.moodTheme, role);
  const currentMood = resolveMoodKey(entry.partId, entry.moodTheme, role);
  const [imageUrl, setImageUrl] = useState(partImageSrc(entry) || "");

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center p-4"
      data-parts-bank-detail
    >
      <button
        type="button"
        className="absolute inset-0"
        style={{
          background: "rgba(22, 20, 18, 0.46)",
          backdropFilter: "blur(8px)",
        }}
        aria-label="Close part"
        onClick={onClose}
      />
      <div
        className="relative flex max-h-[92vh] w-full max-w-[820px] flex-col items-center gap-5 overflow-y-auto sm:flex-row sm:items-stretch"
      >
        <div className="relative flex shrink-0 items-center justify-center overflow-visible px-4 py-3">
          <div
            className="ps-aura-breath pointer-events-none absolute h-[420px] w-[340px] rounded-full"
            style={{
              background: `radial-gradient(circle, ${theme.glow} 0%, transparent 68%)`,
            }}
          />
          <div className="ps-card-summon relative">
            <PartMoodCard
              entry={entry}
              size="zoomed"
              flipped={flipped}
              showActions={false}
              onOpen={onFlip}
              onFlip={onFlip}
              backContent={
                <div className="flex h-full flex-col" data-parts-card-art-mood>
                  <div className="flex items-start justify-between gap-2">
                    <p
                      className="text-sm font-semibold"
                      style={{ color: theme.frame }}
                    >
                      Card Art & Mood
                    </p>
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        onFlip();
                      }}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-full text-sm"
                      style={{
                        background: "var(--ps-pill)",
                        color: theme.frame,
                      }}
                      aria-label="Flip card"
                    >
                      ↻
                    </button>
                  </div>
                  <div className="mt-3 grid grid-cols-4 gap-2">
                    {MOOD_KEYS.map((key) => (
                      <button
                        key={key}
                        type="button"
                        disabled={busy}
                        onClick={(event) => {
                          event.stopPropagation();
                          void onSaveMood({ moodTheme: key, imageUrl });
                        }}
                        className="flex flex-col items-center gap-1 rounded-xl px-1 py-2"
                        style={{
                          background:
                            currentMood === key
                              ? MOOD_THEME[key].badgeBg
                              : "transparent",
                        }}
                        aria-label={MOOD_THEME[key].label}
                      >
                        <span
                          className="h-5 w-5 rounded-full"
                          style={{ background: MOOD_THEME[key].frame }}
                        />
                        <span
                          className="text-[9px] font-semibold"
                          style={{ color: "var(--ps-muted-2)" }}
                        >
                          {MOOD_THEME[key].label.split(" ")[0]}
                        </span>
                      </button>
                    ))}
                  </div>
                  <input
                    value={imageUrl}
                    onClick={(event) => event.stopPropagation()}
                    onChange={(event) => setImageUrl(event.target.value)}
                    placeholder="Image URL"
                    className="ps-field mt-3 w-full rounded-xl px-3 py-2 text-xs"
                  />
                  <input
                    type="file"
                    accept="image/*"
                    onClick={(event) => event.stopPropagation()}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () => {
                        if (typeof reader.result === "string") {
                          setImageUrl(reader.result);
                          void onSaveMood({
                            moodTheme: currentMood,
                            imageUrl: reader.result,
                          });
                        }
                      };
                      reader.readAsDataURL(file);
                    }}
                    className="mt-2 w-full text-[11px]"
                    style={{ color: "var(--ps-muted-2)" }}
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={(event) => {
                      event.stopPropagation();
                      void onSaveMood({ moodTheme: currentMood, imageUrl });
                    }}
                    className="mt-2 rounded-full px-3 py-1.5 text-xs font-semibold text-white"
                    style={{ background: theme.frame }}
                  >
                    Save art
                  </button>
                  <p
                    className="mt-auto pt-3 text-center text-xs font-semibold"
                    style={{ color: theme.frame }}
                  >
                    Click card to flip back ↻
                  </p>
                </div>
              }
            />
            {!flipped && (
              <p
                className="mt-3 rounded-full px-3 py-1 text-center text-xs font-semibold shadow-sm"
                style={{ color: theme.frame, background: "var(--ps-pill)" }}
              >
                Click card to change art ↻
              </p>
            )}
          </div>
        </div>

        <div
          className="ps-panel-unfurl w-full min-w-0 flex-1 rounded-[22px] p-[22px] shadow-[0_18px_40px_rgba(30,28,24,0.16)]"
          style={{ flex: "1 1 350px", background: "var(--ps-panel)" }}
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3
                className="text-xl font-semibold tracking-[-0.015em]"
                style={{ color: "var(--ps-ink-soft)" }}
              >
                {entry.name}
              </h3>
              <p
                className="mt-1 text-[11px] font-semibold uppercase tracking-[0.06em]"
                style={{ color: theme.frame }}
              >
                {role}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-full px-3 py-1 text-xs font-semibold"
              style={{ background: "var(--ps-chip)", color: "var(--ps-input-text)" }}
            >
              Close
            </button>
          </div>

          {isActiveBankStatus(entry.status) && (
            <div className="mt-4 flex flex-wrap gap-2" data-parts-bank-transform>
              <button
                type="button"
                onClick={onOpenFocus}
                className="rounded-full px-4 py-2 text-sm font-semibold text-white"
                style={{
                  background: theme.frame,
                  boxShadow: `0 6px 18px ${theme.glow}`,
                }}
                data-parts-open-focus
              >
                Open Focus Session
              </button>
              <button
                type="button"
                onClick={onToggleWorkspace}
                className="rounded-full px-4 py-2 text-sm font-semibold"
                style={{
                  background: selected ? theme.frame : "var(--ps-chip)",
                  color: selected ? "#fff" : "var(--ps-input-text)",
                }}
              >
                {selected ? "✓ Selected" : "+ Workspace"}
              </button>
            </div>
          )}

          <div
            className="mt-4 space-y-2 text-sm"
            style={{ color: "var(--ps-input-text)" }}
          >
            <p>
              <span className="font-semibold">About this part:</span>{" "}
              {entry.scratchpad?.trim() || "No notes yet."}
            </p>
            <p>
              <span className="font-semibold">Needs:</span>{" "}
              {previewList(entry.needs, "None yet")}
            </p>
            <p>
              <span className="font-semibold">Fears:</span>{" "}
              {previewList(entry.fears, "None yet")}
            </p>
            <p>
              <span className="font-semibold">Impressions:</span>{" "}
              {impressionCount(entry)} saved
            </p>
          </div>

          {isActiveBankStatus(entry.status) && (
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onOpenRole}
                className="ps-mood-badge rounded-full px-3 py-1.5 text-xs font-semibold"
                style={{ background: theme.badgeBg, color: theme.badgeText }}
              >
                Role
              </button>
              <button
                type="button"
                onClick={onTogglePin}
                className="ps-mood-badge rounded-full px-3 py-1.5 text-xs font-semibold"
                style={{ background: theme.badgeBg, color: theme.badgeText }}
              >
                {entry.pinned ? "Pinned" : "Pin to Dashboard"}
              </button>
              <button
                type="button"
                onClick={onOpenSplit}
                className="ps-mood-badge rounded-full px-3 py-1.5 text-xs font-semibold"
                style={{ background: theme.badgeBg, color: theme.badgeText }}
              >
                Split Part
              </button>
              <button
                type="button"
                onClick={onArchive}
                className="ps-mood-badge rounded-full px-3 py-1.5 text-xs font-semibold"
                style={{ background: theme.badgeBg, color: theme.badgeText }}
              >
                Archive
              </button>
            </div>
          )}

          {!isActiveBankStatus(entry.status) && (
            <div className="mt-4 flex flex-wrap gap-2">
              {entry.status === "FADED" && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={onRestore}
                  className="rounded-full px-3 py-1.5 text-xs font-semibold text-white"
                  style={{ background: theme.frame }}
                >
                  Restore
                </button>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={onPermanentDelete}
                className="rounded-full px-3 py-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300"
              >
                Permanently delete
              </button>
            </div>
          )}

          {roleForm}
          {splitForm}

          <div className="mt-5">
            <h4
              className="mb-2 text-sm font-semibold"
              style={{ color: "var(--ps-ink-soft)" }}
            >
              Transformation history
            </h4>
            <div className="space-y-2" data-parts-bank-history>
              {(entry.history ?? []).length === 0 && (
                <p className="text-sm" style={{ color: "var(--ps-muted-2)" }}>
                  No transformations yet.
                </p>
              )}
              {(entry.history ?? []).map((item, index) => (
                <div
                  key={`${item.at}-${index}`}
                  className="rounded-xl px-3 py-2"
                  style={{ background: "var(--ps-history)" }}
                >
                  <p className="text-sm" style={{ color: "var(--ps-input-text)" }}>
                    {item.summary}
                  </p>
                  {item.note && (
                    <p className="mt-1 text-xs" style={{ color: "var(--ps-muted-2)" }}>
                      {item.note}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
