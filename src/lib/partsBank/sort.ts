import type { DecryptedPartsBankEntry } from "./types";

export type PartsBankSort = "recent" | "most-used" | "az";

export const PARTS_BANK_SORT_OPTIONS: Array<{
  id: PartsBankSort;
  label: string;
}> = [
  { id: "recent", label: "Recent" },
  { id: "most-used", label: "Most used" },
  { id: "az", label: "A–Z" },
];

function partName(entry: DecryptedPartsBankEntry): string {
  return (entry.name || entry.label || "").trim();
}

function updatedAtMs(entry: DecryptedPartsBankEntry): number {
  const value = Date.parse(entry.updatedAt);
  return Number.isFinite(value) ? value : 0;
}

export function matchesPartsBankQuery(
  entry: DecryptedPartsBankEntry,
  query: string
): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  const type = (
    entry.partType === "custom" && entry.customPartType
      ? entry.customPartType
      : entry.partType || "custom"
  ).toLowerCase();
  const haystack = `${entry.name} ${entry.label ?? ""} ${type}`.toLowerCase();
  return haystack.includes(needle);
}

export function sortPartsBankEntries(
  entries: DecryptedPartsBankEntry[],
  sort: PartsBankSort
): DecryptedPartsBankEntry[] {
  const next = [...entries];
  next.sort((a, b) => {
    if (sort === "az") {
      const byName = partName(a).localeCompare(partName(b), undefined, {
        sensitivity: "base",
      });
      if (byName !== 0) return byName;
      return updatedAtMs(b) - updatedAtMs(a);
    }
    if (sort === "most-used") {
      const byUsage = (b.appearanceCount ?? 0) - (a.appearanceCount ?? 0);
      if (byUsage !== 0) return byUsage;
      return updatedAtMs(b) - updatedAtMs(a);
    }
    return updatedAtMs(b) - updatedAtMs(a);
  });
  return next;
}

export function filterAndSortPartsBank(
  entries: DecryptedPartsBankEntry[],
  query: string,
  sort: PartsBankSort
): DecryptedPartsBankEntry[] {
  return sortPartsBankEntries(
    entries.filter((entry) => matchesPartsBankQuery(entry, query)),
    sort
  );
}
