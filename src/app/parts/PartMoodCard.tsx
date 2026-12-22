"use client";

import type { DragEvent } from "react";
import { Pin, RotateCw } from "lucide-react";
import type { DecryptedPartsBankEntry } from "@/lib/partsBank";
import { moodThemeFor, partImageSrc } from "./moodThemes";

type Props = {
  entry: DecryptedPartsBankEntry;
  flipped?: boolean;
  selected?: boolean;
  compact?: boolean;
  dropTarget?: boolean;
  dragging?: boolean;
  showActions?: boolean;
  onFlip?: () => void;
  onOpen?: () => void;
  onTogglePin?: () => void;
  onToggleWorkspace?: () => void;
  onDragStart?: () => void;
  onDragEnd?: () => void;
  onDragOver?: (event: DragEvent) => void;
  onDrop?: (event: DragEvent) => void;
};

function roleLabel(entry: DecryptedPartsBankEntry): string {
  if (entry.partType === "custom" && entry.customPartType) {
    return entry.customPartType;
  }
  return entry.partType || "custom";
}

function aboutSnippet(entry: DecryptedPartsBankEntry): string {
  if (entry.scratchpad?.trim()) return entry.scratchpad.trim();
  const needs = (entry.needs ?? []).filter(Boolean);
  if (needs.length > 0) return `Needs ${needs.slice(0, 2).join(", ")}`;
  const fears = (entry.fears ?? []).filter(Boolean);
  if (fears.length > 0) return `Fears ${fears.slice(0, 2).join(", ")}`;
  return "This part is ready for a closer look.";
}

function formatUpdated(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Recently";
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export default function PartMoodCard({
  entry,
  flipped = false,
  selected = false,
  compact = false,
  dropTarget = false,
  dragging = false,
  showActions = true,
  onFlip,
  onOpen,
  onTogglePin,
  onToggleWorkspace,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDrop,
}: Props) {
  const theme = moodThemeFor(entry.partId, entry.moodTheme);
  const image = partImageSrc(entry);

  return (
    <div
      className={`relative ${compact ? "h-[168px] w-[132px] shrink-0" : "aspect-[5/7]"} ${
        dragging ? "opacity-60" : ""
      }`}
      style={{ perspective: "1200px" }}
      data-parts-bank-entry={entry.name}
      draggable={Boolean(onDragStart)}
      onDragStart={(event) => {
        event.dataTransfer.setData("text/plain", entry.partId);
        event.dataTransfer.effectAllowed = "move";
        onDragStart?.();
      }}
      onDragEnd={onDragEnd}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      {dropTarget && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center rounded-[22px] bg-amber-100/80 text-sm font-semibold text-amber-900 ring-2 ring-amber-400">
          Drop to Merge
        </div>
      )}
      <div
        className="relative h-full w-full transition-transform duration-500"
        style={{
          transformStyle: "preserve-3d",
          transform: flipped ? "rotateY(180deg)" : "rotateY(0deg)",
        }}
      >
        <article
          className={`absolute inset-0 flex flex-col overflow-hidden rounded-[22px] border border-white/70 bg-white shadow-[0_12px_28px_rgba(15,23,42,0.10)] ${
            selected ? "ring-2 ring-indigo-400 ring-offset-2" : ""
          }`}
          style={{ backfaceVisibility: "hidden" }}
        >
          <button
            type="button"
            onClick={onOpen}
            className="relative flex min-h-0 flex-1 flex-col text-left"
          >
            <div
              className="relative flex min-h-[58%] items-end overflow-hidden"
              style={{ background: theme.surface }}
            >
              {image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={image}
                  alt=""
                  className="absolute inset-0 h-full w-full object-cover"
                />
              ) : (
                <div
                  className="absolute inset-0 flex items-center justify-center text-4xl font-semibold"
                  style={{ color: theme.ink }}
                >
                  {(entry.name || "?").slice(0, 1).toUpperCase()}
                </div>
              )}
            </div>
            <div className={`flex flex-col gap-1 ${compact ? "px-2 py-2" : "px-3 py-3"}`}>
              <h2
                className={`truncate font-semibold text-slate-900 ${
                  compact ? "text-xs" : "text-sm sm:text-base"
                }`}
              >
                {entry.name}
              </h2>
              <span className="w-fit rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                {roleLabel(entry)}
              </span>
            </div>
          </button>
          {showActions && (
            <div className={`flex flex-col gap-1.5 ${compact ? "px-2 pb-2" : "px-2.5 pb-2.5"}`}>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={onTogglePin}
                  className={`inline-flex min-w-0 items-center gap-1 rounded-full px-2 py-1 text-[10px] font-medium ${
                    entry.pinned
                      ? "bg-amber-100 text-amber-900"
                      : "bg-slate-100 text-slate-600"
                  }`}
                  aria-label={entry.pinned ? "Pinned" : "Pin to Dashboard"}
                  data-parts-pin
                >
                  <Pin className="h-3 w-3 shrink-0" />
                  <span className="truncate">
                    {entry.pinned ? "Pinned" : "Pin to Dashboard"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={onFlip}
                  className="ml-auto inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-700"
                  aria-label="Flip card"
                  data-parts-flip
                >
                  <RotateCw className="h-3.5 w-3.5" />
                </button>
              </div>
              <button
                type="button"
                onClick={onToggleWorkspace}
                className={`w-full rounded-full px-2 py-1 text-[10px] font-semibold ${
                  selected
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-900 text-white"
                }`}
                data-parts-workspace-toggle
              >
                {selected ? "✓ Selected" : "+ Workspace"}
              </button>
            </div>
          )}
        </article>
        <article
          className="absolute inset-0 flex flex-col overflow-hidden rounded-[22px] border border-white/70 bg-white p-3 shadow-[0_12px_28px_rgba(15,23,42,0.10)]"
          style={{
            backfaceVisibility: "hidden",
            transform: "rotateY(180deg)",
          }}
        >
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            About this part
          </p>
          <p className="mt-2 line-clamp-6 text-sm leading-relaxed text-slate-700">
            {aboutSnippet(entry)}
          </p>
          <p className="mt-auto text-[11px] text-slate-500">
            Last updated {formatUpdated(entry.updatedAt)}
          </p>
          {showActions && (
            <button
              type="button"
              onClick={onFlip}
              className="mt-3 inline-flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-700"
              aria-label="Flip card"
            >
              <RotateCw className="h-3.5 w-3.5" />
            </button>
          )}
        </article>
      </div>
    </div>
  );
}
