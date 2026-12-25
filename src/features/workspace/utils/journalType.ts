import type { JournalType } from "@/features/workspace/types/Journal";

export type JournalMode = "normal" | "textThread" | "aiSession";

export type JournalDrawerEditor =
  | "modeSelection"
  | "normal"
  | "textThread"
  | "aiSession";

export function normalizeJournalType(value: unknown): JournalType | null {
  return value === "normal" || value === "textThread" || value === "aiSession"
    ? value
    : null;
}

export function getJournalTypeLabel(
  journalType: unknown
): "Journal" | "Text thread" | "AI session" {
  const type = normalizeJournalType(journalType) ?? "normal";
  if (type === "textThread") return "Text thread";
  if (type === "aiSession") return "AI session";
  return "Journal";
}

/**
 * UI helper: derive the editor mode from an entry's journalType.
 * - Defaults to "normal" for legacy / invalid values.
 * - Forces "normal" for impressions regardless of stored value.
 */
export function getJournalModeFromType(
  journalType: unknown,
  options?: { isImpression?: boolean }
): JournalMode {
  const mode = normalizeJournalType(journalType) ?? "normal";
  return options?.isImpression ? "normal" : mode;
}

/**
 * Decide which journal drawer editor to show for the current mode.
 */
export function resolveJournalDrawerEditor(options: {
  journalMode: JournalMode | null;
  activeEntryId: string | null;
  showJournalModeSelection: boolean;
  isImpressionJournal: boolean;
}): JournalDrawerEditor {
  if (
    options.showJournalModeSelection ||
    (options.journalMode === null && options.activeEntryId === null)
  ) {
    return "modeSelection";
  }
  if (options.isImpressionJournal) return "normal";
  if (options.journalMode === "textThread") return "textThread";
  if (options.journalMode === "aiSession") return "aiSession";
  return "normal";
}
