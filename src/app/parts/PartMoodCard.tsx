"use client";

import type { DragEvent, MouseEvent, ReactNode } from "react";
import { Pin } from "lucide-react";
import type { DecryptedPartsBankEntry } from "@/lib/partsBank";
import CardArtwork from "./CardArtwork";
import { moodThemeFor, partImageSrc, partRoleLabel } from "./moodThemes";
import "./partsCards.css";

type CardSize = "grid" | "mini" | "zoomed";

type Props = {
  entry: DecryptedPartsBankEntry;
  flipped?: boolean;
  selected?: boolean;
  size?: CardSize;
  dropTarget?: boolean;
  dragging?: boolean;
  showActions?: boolean;
  backContent?: ReactNode;
  onFlip?: () => void;
  onOpen?: () => void;
  onTogglePin?: () => void;
  onToggleWorkspace?: () => void;
  onDragStart?: () => void;
  onDragEnd?: () => void;
  onDragOver?: (event: DragEvent) => void;
  onDrop?: (event: DragEvent) => void;
};

function quotedSummary(entry: DecryptedPartsBankEntry): string {
  if (entry.scratchpad?.trim()) return entry.scratchpad.trim();
  const fears = (entry.fears ?? []).filter(Boolean);
  if (fears.length > 0) return fears.slice(0, 2).join(", ");
  return "This part is ready for a closer look.";
}

function needsSnippet(entry: DecryptedPartsBankEntry): string {
  const needs = (entry.needs ?? []).filter(Boolean);
  if (needs.length === 0) return "Still getting to know this part.";
  return needs.slice(0, 3).join(", ");
}

export default function PartMoodCard({
  entry,
  flipped = false,
  selected = false,
  size = "grid",
  dropTarget = false,
  dragging = false,
  showActions = true,
  backContent,
  onFlip,
  onOpen,
  onTogglePin,
  onToggleWorkspace,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDrop,
}: Props) {
  const role = partRoleLabel(entry);
  const theme = moodThemeFor(entry.partId, entry.moodTheme, role);
  const mini = size === "mini";
  const zoomed = size === "zoomed";
  const height = zoomed ? 374 : mini ? 148 : 248;
  const width = zoomed ? 268 : mini ? 132 : undefined;
  const artHeight = zoomed ? 248 : mini ? 92 : 148;
  const radius = zoomed ? 22 : mini ? 16 : 18;
  const padding = mini ? 8 : 10;
  const border = dropTarget
    ? `2.5px solid ${theme.frame}`
    : selected || zoomed
      ? `${zoomed ? "2.5px" : "2px"} solid ${theme.frame}`
      : "1.5px solid var(--ps-card-border)";

  const stop = (event: MouseEvent) => {
    event.stopPropagation();
  };

  return (
    <div
      className={`ps-collectible relative ${mini ? "shrink-0" : "w-full"} ${
        dragging ? "opacity-60" : ""
      }`}
      style={{
        height,
        width,
        perspective: "1200px",
      }}
      data-parts-bank-entry={entry.name}
      data-selected={selected ? "true" : "false"}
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
        <div
          className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center text-sm font-semibold"
          style={{
            borderRadius: radius,
            background: "var(--ps-drop)",
            color: theme.frame,
          }}
        >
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
          className="absolute inset-0 flex flex-col"
          style={{
            backfaceVisibility: "hidden",
            borderRadius: radius,
            padding,
            background: "var(--ps-card)",
            border,
            boxShadow: zoomed
              ? `0 26px 60px rgba(0,0,0,0.32), 0 0 34px ${theme.glow}`
              : "var(--ps-card-shadow)",
          }}
          onMouseEnter={(event) => {
            if (zoomed) return;
            event.currentTarget.style.boxShadow = `var(--ps-card-shadow-hover), 0 0 18px ${theme.glow}`;
          }}
          onMouseLeave={(event) => {
            if (zoomed) return;
            event.currentTarget.style.boxShadow = "var(--ps-card-shadow)";
          }}
        >
          <button
            type="button"
            onClick={onOpen}
            className="relative block w-full text-left"
          >
            <CardArtwork
              mood={theme.key}
              imageUrl={partImageSrc(entry)}
              height={artHeight}
            />
            {(entry.pinned || selected) && !mini && (
              <span
                className="absolute left-2 top-2 inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1"
                style={{
                  background: "var(--ps-badge)",
                  color: theme.frame,
                  boxShadow: "0 2px 6px rgba(30,28,24,0.10)",
                  fontSize: 10,
                  fontWeight: 700,
                }}
                aria-label={selected ? "Selected" : "Pinned"}
                data-parts-card-badge
              >
                {selected ? "✓" : <Pin className="h-2.5 w-2.5" />}
              </span>
            )}
          </button>
          {showActions && (
            <div className="ps-card-actions absolute right-3 top-3 z-10 flex items-center gap-1.5">
              {onToggleWorkspace && (
                <button
                  type="button"
                  onClick={(event) => {
                    stop(event);
                    onToggleWorkspace();
                  }}
                  className={`rounded-full font-semibold ${
                    mini ? "px-2 py-0.5 text-[9px]" : "px-2.5 py-1 text-[10px]"
                  }`}
                  style={{
                    background: selected ? theme.frame : "var(--ps-pill)",
                    color: selected ? "#fff" : "var(--ps-input-text)",
                    boxShadow: "0 4px 10px rgba(30,28,24,0.12)",
                  }}
                  data-parts-workspace-toggle
                >
                  {selected ? "✓ Selected" : "+ Workspace"}
                </button>
              )}
              {onFlip && (
                <button
                  type="button"
                  onClick={(event) => {
                    stop(event);
                    onFlip();
                  }}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-full text-sm"
                  style={{
                    background: "var(--ps-pill)",
                    color: "var(--ps-input-text)",
                    boxShadow: "0 4px 10px rgba(30,28,24,0.12)",
                  }}
                  aria-label="Flip card"
                  data-parts-flip
                >
                  ↻
                </button>
              )}
            </div>
          )}
          {!entry.pinned && onTogglePin && showActions && !mini && (
            <button
              type="button"
              onClick={(event) => {
                stop(event);
                onTogglePin();
              }}
              className="ps-card-actions absolute left-3 top-3 z-10 inline-flex h-6 w-6 items-center justify-center rounded-full"
              style={{
                background: "var(--ps-pill)",
                color: theme.frame,
                boxShadow: "0 4px 10px rgba(30,28,24,0.12)",
              }}
              aria-label="Pin to Dashboard"
              data-parts-pin
            >
              <Pin className="h-3 w-3" />
            </button>
          )}
          <button
            type="button"
            onClick={onOpen}
            className="flex flex-1 flex-col items-center justify-center px-1 pt-2 text-center"
          >
            <h2
              className="w-full truncate"
              style={{
                fontSize: mini ? 13 : 15.5,
                fontWeight: 600,
                letterSpacing: "-0.015em",
                color: "var(--ps-ink-soft)",
              }}
            >
              {entry.name}
            </h2>
            <p
              className="mt-1 w-full truncate uppercase"
              style={{
                fontSize: 11,
                fontWeight: 600,
                letterSpacing: "0.06em",
                color: theme.frame,
              }}
            >
              {role}
            </p>
          </button>
        </article>
        <article
          className="absolute inset-0 flex flex-col"
          style={{
            backfaceVisibility: "hidden",
            transform: "rotateY(180deg)",
            borderRadius: radius,
            padding: zoomed ? 16 : 12,
            background: "var(--ps-card)",
            border,
            boxShadow: zoomed
              ? `0 26px 60px rgba(0,0,0,0.32), 0 0 34px ${theme.glow}`
              : "var(--ps-card-shadow)",
          }}
          onClick={zoomed ? onFlip : undefined}
        >
          {backContent ? (
            backContent
          ) : (
            <>
              <div className="flex items-start justify-between gap-2">
                <p
                  className="truncate text-sm font-semibold"
                  style={{ color: theme.frame }}
                >
                  {entry.name}
                </p>
                {onFlip && (
                  <button
                    type="button"
                    onClick={onFlip}
                    className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm"
                    style={{
                      background: "var(--ps-pill)",
                      color: theme.frame,
                      boxShadow: "0 4px 10px rgba(30,28,24,0.12)",
                    }}
                    aria-label="Flip card"
                  >
                    ↻
                  </button>
                )}
              </div>
              <p
                className="mt-3 line-clamp-4 text-sm leading-relaxed"
                style={{ color: "var(--ps-input-text)" }}
              >
                “{quotedSummary(entry)}”
              </p>
              <p
                className="mt-3 text-xs leading-relaxed"
                style={{ color: "var(--ps-muted-2)" }}
              >
                <span className="font-semibold">Needs:</span> {needsSnippet(entry)}
              </p>
              <button
                type="button"
                onClick={onOpen}
                className="mt-auto text-center text-xs font-semibold"
                style={{ color: theme.frame }}
              >
                Click to open details
              </button>
            </>
          )}
        </article>
      </div>
    </div>
  );
}
