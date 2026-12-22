"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Archive, ArrowLeft, Check, Eye, Search, X } from "lucide-react";
import { toast } from "react-hot-toast";
import { listCanvasMaps } from "@/lib/canvasAdapter/client";
import {
  createWorkspaceFromBankParts,
  deletePartsBankEntry,
  fadePartsBankEntry,
  filterAndSortPartsBank,
  isActiveBankStatus,
  listPartsBank,
  mergePartsBankEntries,
  PARTS_BANK_SORT_OPTIONS,
  PartsBankVaultLockedError,
  restorePartsBankEntry,
  shiftPartsBankEntry,
  splitPartsBankEntry,
  type DecryptedPartsBankEntry,
  type PartsBankImportMode,
  type PartsBankSort,
} from "@/lib/partsBank";

type MapLink = {
  id: string;
  title: string;
};

type TransformMode = "shift" | "merge" | "split" | "fade" | null;

type RoleTheme = {
  frame: string;
  pill: string;
  art: string;
};

type PartsBinderProps = {
  variant?: "page" | "overlay";
  onClose?: () => void;
};

function partTypeLabel(entry: DecryptedPartsBankEntry): string {
  if (entry.partType === "custom" && entry.customPartType) {
    return entry.customPartType;
  }
  return entry.partType || "custom";
}

function roleTheme(entry: DecryptedPartsBankEntry, muted: boolean): RoleTheme {
  const role = `${entry.partType || ""} ${entry.customPartType || ""}`.toLowerCase();
  const base = muted
    ? {
        frame: "border-slate-300 dark:border-slate-600",
        pill: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
        art: "from-slate-100 via-slate-50 to-stone-50 dark:from-slate-800 dark:via-slate-900 dark:to-slate-800",
      }
    : role.includes("manager")
      ? {
          frame: "border-indigo-300 dark:border-indigo-400/60",
          pill: "bg-indigo-50 text-indigo-800 dark:bg-indigo-900/70 dark:text-indigo-100",
          art: "from-indigo-50 via-slate-50 to-sky-50 dark:from-indigo-950 dark:via-slate-900 dark:to-slate-800",
        }
      : role.includes("firefighter")
        ? {
            frame: "border-amber-300 dark:border-amber-400/60",
            pill: "bg-amber-50 text-amber-900 dark:bg-amber-900/60 dark:text-amber-100",
            art: "from-amber-50 via-orange-50 to-rose-50 dark:from-amber-950 dark:via-slate-900 dark:to-slate-800",
          }
        : role.includes("exile")
          ? {
              frame: "border-violet-300 dark:border-violet-400/60",
              pill: "bg-violet-50 text-violet-800 dark:bg-violet-900/60 dark:text-violet-100",
              art: "from-violet-50 via-rose-50 to-fuchsia-50 dark:from-violet-950 dark:via-slate-900 dark:to-slate-800",
            }
          : {
              frame: "border-teal-300 dark:border-teal-400/60",
              pill: "bg-teal-50 text-teal-800 dark:bg-teal-900/60 dark:text-teal-100",
              art: "from-teal-50 via-emerald-50 to-lime-50 dark:from-teal-950 dark:via-slate-900 dark:to-slate-800",
            };
  return base;
}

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

function listOrEmpty(value: string[] | undefined): string[] {
  return Array.isArray(value) ? value.filter(Boolean) : [];
}

function essenceLines(entry: DecryptedPartsBankEntry): string[] {
  const lines: string[] = [];
  const needs = listOrEmpty(entry.needs);
  const fears = listOrEmpty(entry.fears);
  if (needs.length > 0) lines.push(`Needs ${needs.slice(0, 2).join(", ")}`);
  if (fears.length > 0) lines.push(`Fears ${fears.slice(0, 2).join(", ")}`);
  if (lines.length < 2 && entry.scratchpad?.trim()) {
    lines.push(entry.scratchpad.trim());
  }
  if (lines.length === 0) {
    const bits = [
      entry.age != null ? `age ${entry.age}` : null,
      entry.gender || null,
    ].filter(Boolean);
    if (bits.length > 0) lines.push(bits.join(" · "));
  }
  return lines.slice(0, 2);
}

function transformBadge(entry: DecryptedPartsBankEntry): string | null {
  if (entry.status === "FADED") return "Faded";
  if (entry.status === "MERGED") return "Merged";
  if (entry.status === "SPLIT") return "Split";
  const last = entry.history?.[entry.history.length - 1];
  if (!last) return null;
  if (last.kind === "shift") return "Shifted";
  if (last.kind === "merge") return "Merged";
  if (last.kind === "split") return "Split";
  if (last.kind === "restore") return "Restored";
  return null;
}

export default function PartsBinder({
  variant = "page",
  onClose,
}: PartsBinderProps) {
  const router = useRouter();
  const [entries, setEntries] = useState<DecryptedPartsBankEntry[]>([]);
  const [mapsById, setMapsById] = useState<Record<string, MapLink>>({});
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<PartsBankSort>("recent");
  const [view, setView] = useState<"active" | "graveyard">("active");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [importMode, setImportMode] = useState<PartsBankImportMode>("light");
  const [busy, setBusy] = useState(false);
  const [transform, setTransform] = useState<TransformMode>(null);
  const [shiftName, setShiftName] = useState("");
  const [shiftType, setShiftType] = useState("custom");
  const [shiftCustomType, setShiftCustomType] = useState("");
  const [shiftDescription, setShiftDescription] = useState("");
  const [note, setNote] = useState("");
  const [mergeName, setMergeName] = useState("");
  const [mergeType, setMergeType] = useState("custom");
  const [mergeCustomType, setMergeCustomType] = useState("");
  const [splitRows, setSplitRows] = useState([
    { name: "", partType: "custom" },
    { name: "", partType: "custom" },
  ]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    setLocked(false);
    try {
      const [bank, maps] = await Promise.all([listPartsBank(), listCanvasMaps()]);
      setEntries(bank);
      const nextMaps: Record<string, MapLink> = {};
      for (const map of maps) {
        nextMaps[map.id] = { id: map.id, title: map.title || "Untitled Map" };
      }
      setMapsById(nextMaps);
    } catch (err) {
      if (err instanceof PartsBankVaultLockedError) {
        setLocked(true);
        setError("Unlock your vault to browse decrypted Parts Binder cards.");
      } else {
        setError(
          err instanceof Error ? err.message : "Could not load Parts Binder"
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (transform) {
        setTransform(null);
        return;
      }
      if (selectedId) {
        setSelectedId(null);
        return;
      }
      if (variant === "overlay") {
        onClose?.();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose, selectedId, transform, variant]);

  const scoped = useMemo(() => {
    if (view === "graveyard") {
      return entries.filter((entry) => !isActiveBankStatus(entry.status));
    }
    return entries.filter((entry) => isActiveBankStatus(entry.status));
  }, [entries, view]);

  const visible = useMemo(
    () => filterAndSortPartsBank(scoped, query, sort),
    [scoped, query, sort]
  );

  const selected = entries.find((entry) => entry.partId === selectedId) ?? null;
  const checked = entries.filter((entry) => checkedIds.includes(entry.partId));
  const selectionMode = view === "active" && checkedIds.length > 0;

  const mapsFor = (entry: DecryptedPartsBankEntry): MapLink[] =>
    (entry.mapIds ?? [])
      .map((id) => mapsById[id] ?? { id, title: "Untitled Map" })
      .sort((a, b) =>
        a.title.localeCompare(b.title, undefined, { sensitivity: "base" })
      );

  const toggleChecked = (partId: string) => {
    setCheckedIds((prev) =>
      prev.includes(partId)
        ? prev.filter((id) => id !== partId)
        : [...prev, partId]
    );
  };

  const openShift = (entry: DecryptedPartsBankEntry) => {
    setShiftName(entry.name);
    setShiftType(entry.partType || "custom");
    setShiftCustomType(entry.customPartType || "");
    setShiftDescription(entry.scratchpad || "");
    setNote("");
    setTransform("shift");
  };

  const openMerge = () => {
    const names = checked.map((entry) => entry.name).filter(Boolean);
    setMergeName(names.join(" + "));
    setMergeType(checked[0]?.partType || "custom");
    setMergeCustomType(checked[0]?.customPartType || "");
    setNote("");
    if (!selectedId && checked[0]) {
      setSelectedId(checked[0].partId);
    }
    setTransform("merge");
  };

  const startWorkspace = async () => {
    setBusy(true);
    try {
      const created = await createWorkspaceFromBankParts(checkedIds, importMode);
      router.push(`/workspace/${created.id}`);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not start workspace"
      );
      setBusy(false);
    }
  };

  const runShift = async () => {
    if (!selected) return;
    setBusy(true);
    try {
      await shiftPartsBankEntry(selected.partId, {
        name: shiftName,
        partType: shiftType,
        customPartType: shiftCustomType,
        scratchpad: shiftDescription,
        note,
      });
      toast.success("Saved the shifted part.");
      setTransform(null);
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not shift part");
    } finally {
      setBusy(false);
    }
  };

  const runMerge = async () => {
    setBusy(true);
    try {
      await mergePartsBankEntries(checkedIds, {
        name: mergeName,
        partType: mergeType,
        customPartType: mergeCustomType,
        note,
      });
      toast.success("Merged into one active part.");
      setCheckedIds([]);
      setTransform(null);
      setSelectedId(null);
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not merge parts");
    } finally {
      setBusy(false);
    }
  };

  const runSplit = async () => {
    if (!selected) return;
    setBusy(true);
    try {
      await splitPartsBankEntry(selected.partId, splitRows, note);
      toast.success("Split into new active parts.");
      setTransform(null);
      setSelectedId(null);
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not split part");
    } finally {
      setBusy(false);
    }
  };

  const runFade = async (entry: DecryptedPartsBankEntry) => {
    setBusy(true);
    try {
      await fadePartsBankEntry(entry.partId, note);
      toast.success("Moved to the Graveyard. You can restore it later.");
      setTransform(null);
      setSelectedId(null);
      setCheckedIds((prev) => prev.filter((id) => id !== entry.partId));
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not fade part");
    } finally {
      setBusy(false);
    }
  };

  const runRestore = async (entry: DecryptedPartsBankEntry) => {
    setBusy(true);
    try {
      await restorePartsBankEntry(entry.partId);
      toast.success("Restored to the active Parts Binder.");
      setSelectedId(null);
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not restore part");
    } finally {
      setBusy(false);
    }
  };

  const runPermanentDelete = async (entry: DecryptedPartsBankEntry) => {
    if (
      !confirm(
        `Permanently delete ${entry.name} from the Parts Binder? Parts already on maps stay put.`
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      await deletePartsBankEntry(entry.partId);
      toast.success("Permanently deleted from the Parts Binder.");
      setSelectedId(null);
      await refresh();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not delete binder card"
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      data-parts-binder
      className={selectionMode ? "pb-44" : undefined}
    >
      <div className="mb-6 flex flex-col gap-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            {variant === "overlay" ? (
              <button
                type="button"
                onClick={onClose}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                aria-label="Close Parts Binder"
                data-parts-binder-close
              >
                <X className="w-5 h-5" />
              </button>
            ) : (
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium bg-white/90 dark:bg-slate-900/80 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700"
                data-parts-binder-back
              >
                <ArrowLeft className="w-4 h-4" />
                Workspaces
              </Link>
            )}
            <h1 className="text-2xl font-semibold leading-none text-slate-900 dark:text-white">
              Parts Binder
            </h1>
            <span className="inline-flex items-center text-[11px] font-semibold px-2.5 py-1 rounded-[14px] bg-white dark:bg-white/90 text-slate-700 dark:text-slate-900 shadow-sm dark:shadow-none">
              {scoped.length} {scoped.length === 1 ? "part" : "parts"}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setView("active");
                setCheckedIds([]);
              }}
              aria-pressed={view === "active"}
              className={`rounded-full px-3 py-1.5 text-xs font-medium ${
                view === "active"
                  ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900"
                  : "bg-white/80 text-slate-700 dark:bg-slate-800 dark:text-slate-200"
              }`}
            >
              Active
            </button>
            <button
              type="button"
              onClick={() => {
                setView("graveyard");
                setCheckedIds([]);
              }}
              aria-pressed={view === "graveyard"}
              className={`rounded-full px-3 py-1.5 text-xs font-medium ${
                view === "graveyard"
                  ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900"
                  : "bg-white/80 text-slate-700 dark:bg-slate-800 dark:text-slate-200"
              }`}
              data-parts-bank-graveyard
            >
              Graveyard
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <label className="relative block w-full sm:max-w-sm">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search by name or type"
              className="w-full rounded-full border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900 pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-white outline-none"
            />
          </label>
          <div
            className="flex flex-wrap gap-2"
            role="group"
            aria-label="Sort Parts Binder"
          >
            {PARTS_BANK_SORT_OPTIONS.map((option) => (
              <button
                key={option.id}
                type="button"
                onClick={() => setSort(option.id)}
                aria-pressed={sort === option.id}
                className={`rounded-full px-3 py-1.5 text-xs font-medium ${
                  sort === option.id
                    ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900"
                    : "bg-white/80 text-slate-700 hover:bg-white dark:bg-slate-800 dark:text-slate-200"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div
        className="rounded-3xl bg-slate-50/90 p-4 dark:bg-slate-900/40 sm:p-6"
        data-parts-binder-sheet
      >
        {loading && (
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Decrypting saved parts…
          </p>
        )}

        {!loading && locked && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            {error}
          </div>
        )}

        {!loading && error && !locked && (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            {error}
          </div>
        )}

        {!loading && !error && visible.length === 0 && (
          <div className="flex flex-col items-center gap-3 py-10 text-center">
            <div className="rounded-full bg-white/70 dark:bg-slate-900/60 p-4">
              <Archive className="w-8 h-8 text-slate-500" />
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md">
              {view === "graveyard"
                ? "No faded, merged, or split parts yet."
                : "No saved parts yet. Name a part on a map and it will appear here after that map autosaves."}
            </p>
          </div>
        )}

        {!loading && !error && visible.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6">
            {visible.map((entry) => {
              const maps = mapsFor(entry);
              const muted = view === "graveyard";
              const theme = roleTheme(entry, muted);
              const selectedCard = checkedIds.includes(entry.partId);
              const badge = transformBadge(entry);
              const essence = essenceLines(entry);
              return (
                <div key={entry.partId} className="flex flex-col gap-2">
                  <article
                    className={`group relative flex aspect-[5/7] flex-col overflow-hidden rounded-2xl border bg-white shadow-sm transition duration-200 dark:bg-slate-950 md:hover:-translate-y-0.5 md:hover:shadow-md ${theme.frame} ${
                      selectedCard
                        ? "ring-2 ring-indigo-400 ring-offset-2 ring-offset-slate-50"
                        : ""
                    } ${muted ? "grayscale-[0.25] opacity-90" : ""}`}
                    data-parts-bank-entry={entry.name}
                  >
                    {view === "active" && (
                      <button
                        type="button"
                        aria-label={
                          selectedCard
                            ? `Deselect ${entry.name}`
                            : `Select ${entry.name}`
                        }
                        aria-pressed={selectedCard}
                        data-parts-binder-select
                        onClick={(event) => {
                          event.stopPropagation();
                          toggleChecked(entry.partId);
                        }}
                        className={`absolute right-2.5 top-2.5 z-10 flex h-9 w-9 items-center justify-center rounded-full border transition ${
                          selectedCard
                            ? "border-indigo-500 bg-indigo-600 text-white opacity-100"
                            : "border-slate-300/90 bg-white/90 text-slate-400 opacity-70 group-hover:opacity-100 dark:border-slate-600 dark:bg-slate-900/90"
                        }`}
                      >
                        <Check className="h-4 w-4" />
                      </button>
                    )}
                    {selectionMode && (
                      <button
                        type="button"
                        aria-label={`Inspect ${entry.name}`}
                        data-parts-binder-inspect
                        onClick={(event) => {
                          event.stopPropagation();
                          setSelectedId(entry.partId);
                        }}
                        className="absolute right-2.5 top-12 z-10 flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white/95 text-slate-600 shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                      >
                        <Eye className="h-4 w-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        if (selectionMode) {
                          toggleChecked(entry.partId);
                          return;
                        }
                        setSelectedId(entry.partId);
                      }}
                      className="flex min-h-0 flex-1 flex-col text-left"
                    >
                      <div className="flex items-start justify-between gap-2 px-3 pt-3 pr-12">
                        <div className="min-w-0">
                          <h2 className="truncate text-sm font-semibold text-slate-900 dark:text-white sm:text-base">
                            {entry.name}
                          </h2>
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${theme.pill}`}
                            >
                              {partTypeLabel(entry)}
                            </span>
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                              {entry.appearanceCount === 1
                                ? "1 map"
                                : `${entry.appearanceCount} maps`}
                            </span>
                          </div>
                        </div>
                      </div>
                      <div
                        className={`mx-3 mt-3 flex min-h-[42%] items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br ${theme.art}`}
                      >
                        {entry.image ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={entry.image}
                            alt=""
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-white/70 text-2xl font-semibold text-slate-700 shadow-inner dark:bg-slate-900/60 dark:text-slate-200">
                            {(entry.name || "?").slice(0, 1).toUpperCase()}
                          </div>
                        )}
                      </div>
                      <div className="flex min-h-0 flex-1 flex-col gap-1.5 px-3 py-3">
                        {essence.map((line) => (
                          <p
                            key={line}
                            className="line-clamp-2 text-[11px] leading-snug text-slate-600 dark:text-slate-300"
                          >
                            {line}
                          </p>
                        ))}
                        {badge && (
                          <span className="inline-flex w-fit rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            {badge}
                          </span>
                        )}
                        <div className="mt-auto flex flex-wrap gap-1">
                          {maps.slice(0, 2).map((map) => (
                            <span
                              key={map.id}
                              className="max-w-full truncate rounded-full bg-slate-100 px-2 py-0.5 text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                            >
                              {map.title}
                            </span>
                          ))}
                        </div>
                      </div>
                    </button>
                  </article>
                  {view === "graveyard" && (
                    <div className="flex flex-col gap-1 px-1 sm:flex-row sm:flex-wrap sm:gap-3">
                      {entry.status === "FADED" && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void runRestore(entry)}
                          className="text-left text-xs font-medium text-slate-700 dark:text-slate-200"
                        >
                          Restore
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void runPermanentDelete(entry)}
                        className="text-left text-xs font-medium text-rose-600"
                      >
                        Permanently delete
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {selectionMode && (
        <div
          className="fixed bottom-6 left-1/2 z-[60] flex w-[min(100%-1.5rem,42rem)] -translate-x-1/2 flex-wrap items-center justify-center gap-2 rounded-full border border-slate-200 bg-white/95 px-3 py-2 shadow-[0_18px_40px_rgba(15,23,42,0.18)] dark:border-slate-700 dark:bg-slate-950/95"
          data-parts-bank-action-dock
        >
          <p className="px-2 text-sm font-medium text-slate-800 dark:text-slate-100">
            {checkedIds.length} selected
          </p>
          <button
            type="button"
            onClick={() => setImportMode("light")}
            aria-pressed={importMode === "light"}
            className={`rounded-full px-3 py-1.5 text-xs font-medium ${
              importMode === "light"
                ? "bg-slate-900 text-white"
                : "bg-slate-100 text-slate-700"
            }`}
          >
            Light
          </button>
          <button
            type="button"
            onClick={() => setImportMode("full")}
            aria-pressed={importMode === "full"}
            className={`rounded-full px-3 py-1.5 text-xs font-medium ${
              importMode === "full"
                ? "bg-slate-900 text-white"
                : "bg-slate-100 text-slate-700"
            }`}
          >
            Full
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void startWorkspace()}
            className="rounded-full bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
          >
            Start workspace ({checkedIds.length})
          </button>
          {checkedIds.length >= 2 && (
            <button
              type="button"
              disabled={busy}
              onClick={openMerge}
              className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 disabled:opacity-50"
            >
              Merge ({checkedIds.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => setCheckedIds([])}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100"
            aria-label="Clear selection"
            data-parts-bank-clear-selection
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {selected && (
        <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center p-0 sm:p-6">
          <button
            type="button"
            className="absolute inset-0 bg-black/40"
            aria-label="Close part profile"
            onClick={() => {
              setSelectedId(null);
              setTransform(null);
            }}
          />
          <div
            className="relative w-full sm:max-w-lg max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white dark:bg-slate-950 p-5 shadow-2xl"
            data-parts-bank-detail
          >
            <div className="flex items-start justify-between gap-3 mb-4">
              <div className="flex items-center gap-3 min-w-0">
                {selected.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={selected.image}
                    alt=""
                    className="w-14 h-14 rounded-full object-cover"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-full flex items-center justify-center text-lg font-semibold bg-slate-200 dark:bg-slate-700">
                    {(selected.name || "?").slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <h3 className="text-xl font-semibold truncate text-slate-900 dark:text-white">
                    {selected.name}
                  </h3>
                  <p className="text-sm text-slate-500">
                    {partTypeLabel(selected)}
                    {selected.age != null ? ` · age ${selected.age}` : ""}
                    {selected.gender ? ` · ${selected.gender}` : ""}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedId(null);
                  setTransform(null);
                }}
                className="rounded-full p-2 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Close part profile"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <dl className="space-y-4 text-sm">
              <div>
                <dt className="font-semibold text-slate-900 dark:text-white">
                  Impressions
                </dt>
                <dd className="text-slate-600 dark:text-slate-300">
                  {impressionCount(selected)} saved
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-slate-900 dark:text-white">
                  Needs
                </dt>
                <dd className="text-slate-600 dark:text-slate-300">
                  {listOrEmpty(selected.needs).join(", ") || "None yet"}
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-slate-900 dark:text-white">
                  Fears
                </dt>
                <dd className="text-slate-600 dark:text-slate-300">
                  {listOrEmpty(selected.fears).join(", ") || "None yet"}
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-slate-900 dark:text-white">
                  Insights
                </dt>
                <dd className="text-slate-600 dark:text-slate-300">
                  {listOrEmpty(selected.insights).join(", ") || "None yet"}
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-slate-900 dark:text-white">
                  Scratchpad
                </dt>
                <dd className="text-slate-600 dark:text-slate-300 whitespace-pre-wrap">
                  {selected.scratchpad?.trim() || "Empty"}
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-slate-900 dark:text-white mb-2">
                  Maps
                </dt>
                <dd className="flex flex-wrap gap-2">
                  {mapsFor(selected).length === 0 && (
                    <span className="text-slate-500">Not on a map yet</span>
                  )}
                  {mapsFor(selected).map((map) => (
                    <Link
                      key={map.id}
                      href={`/workspace/${map.id}`}
                      className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-xs text-slate-700 dark:text-slate-200"
                    >
                      {map.title}
                    </Link>
                  ))}
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-slate-900 dark:text-white mb-2">
                  Transformation history
                </dt>
                <dd className="space-y-2" data-parts-bank-history>
                  {(selected.history ?? []).length === 0 && (
                    <p className="text-slate-500">No transformations yet.</p>
                  )}
                  {(selected.history ?? []).map((item, index) => (
                    <div
                      key={`${item.at}-${index}`}
                      className="rounded-xl bg-slate-50 dark:bg-slate-900 px-3 py-2"
                    >
                      <p className="text-slate-800 dark:text-slate-100">
                        {item.summary}
                      </p>
                      {item.note && (
                        <p className="text-xs text-slate-500 mt-1">{item.note}</p>
                      )}
                    </div>
                  ))}
                </dd>
              </div>
            </dl>

            {isActiveBankStatus(selected.status) && (
              <div className="mt-5 grid grid-cols-2 gap-2" data-parts-bank-transform>
                <button
                  type="button"
                  onClick={() => openShift(selected)}
                  className="rounded-full px-3 py-2 text-sm font-medium bg-slate-100 dark:bg-slate-800"
                >
                  Shift / Rename
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const nextIds = checkedIds.includes(selected.partId)
                      ? checkedIds
                      : [...checkedIds, selected.partId];
                    setCheckedIds(nextIds);
                    const names = entries
                      .filter((entry) => nextIds.includes(entry.partId))
                      .map((entry) => entry.name)
                      .filter(Boolean);
                    setMergeName(names.join(" + ") || selected.name);
                    setMergeType(selected.partType || "custom");
                    setMergeCustomType(selected.customPartType || "");
                    setNote("");
                    setTransform("merge");
                  }}
                  className="rounded-full px-3 py-2 text-sm font-medium bg-slate-100 dark:bg-slate-800"
                >
                  Merge
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSplitRows([
                      { name: "", partType: selected.partType || "custom" },
                      { name: "", partType: selected.partType || "custom" },
                    ]);
                    setNote("");
                    setTransform("split");
                  }}
                  className="rounded-full px-3 py-2 text-sm font-medium bg-slate-100 dark:bg-slate-800"
                >
                  Split
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNote("");
                    setTransform("fade");
                  }}
                  className="rounded-full px-3 py-2 text-sm font-medium bg-slate-100 dark:bg-slate-800"
                >
                  Fade away
                </button>
              </div>
            )}

            {selected.status === "FADED" && (
              <div className="mt-5 flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void runRestore(selected)}
                  className="rounded-full px-3 py-2 text-sm font-medium bg-slate-900 text-white"
                >
                  Restore
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void runPermanentDelete(selected)}
                  className="rounded-full px-3 py-2 text-sm font-medium text-rose-600"
                >
                  Permanently delete
                </button>
              </div>
            )}

            {transform === "shift" && (
              <form
                className="mt-4 space-y-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  void runShift();
                }}
              >
                <input
                  value={shiftName}
                  onChange={(event) => setShiftName(event.target.value)}
                  placeholder="Name"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
                <select
                  value={shiftType}
                  onChange={(event) => setShiftType(event.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                >
                  <option value="manager">manager</option>
                  <option value="firefighter">firefighter</option>
                  <option value="exile">exile</option>
                  <option value="custom">custom</option>
                </select>
                {shiftType === "custom" && (
                  <input
                    value={shiftCustomType}
                    onChange={(event) => setShiftCustomType(event.target.value)}
                    placeholder="Custom role"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                )}
                <textarea
                  value={shiftDescription}
                  onChange={(event) => setShiftDescription(event.target.value)}
                  placeholder="Description"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
                <input
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder="What shifted? (optional)"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-full px-4 py-2 text-sm font-semibold bg-slate-900 text-white"
                >
                  Save shift
                </button>
              </form>
            )}

            {transform === "merge" && (
              <form
                className="mt-4 space-y-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  void runMerge();
                }}
              >
                <p className="text-sm text-slate-600">
                  Select at least two active parts, then confirm the unified
                  name.
                </p>
                <div className="space-y-2">
                  {entries
                    .filter((entry) => isActiveBankStatus(entry.status))
                    .map((entry) => (
                      <label
                        key={entry.partId}
                        className="flex items-center gap-2 text-sm text-slate-700"
                      >
                        <input
                          type="checkbox"
                          checked={checkedIds.includes(entry.partId)}
                          onChange={() => toggleChecked(entry.partId)}
                        />
                        {entry.name}
                      </label>
                    ))}
                </div>
                <input
                  value={mergeName}
                  onChange={(event) => setMergeName(event.target.value)}
                  placeholder="Unified name"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
                <select
                  value={mergeType}
                  onChange={(event) => setMergeType(event.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                >
                  <option value="manager">manager</option>
                  <option value="firefighter">firefighter</option>
                  <option value="exile">exile</option>
                  <option value="custom">custom</option>
                </select>
                {mergeType === "custom" && (
                  <input
                    value={mergeCustomType}
                    onChange={(event) => setMergeCustomType(event.target.value)}
                    placeholder="Custom role"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                )}
                <input
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder="Optional note"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  disabled={busy || checkedIds.length < 2}
                  className="rounded-full px-4 py-2 text-sm font-semibold bg-slate-900 text-white disabled:opacity-50"
                >
                  Merge {checkedIds.length} parts
                </button>
              </form>
            )}

            {transform === "split" && (
              <form
                className="mt-4 space-y-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  void runSplit();
                }}
              >
                {splitRows.map((row, index) => (
                  <div key={index} className="grid grid-cols-2 gap-2">
                    <input
                      value={row.name}
                      onChange={(event) =>
                        setSplitRows((prev) =>
                          prev.map((item, itemIndex) =>
                            itemIndex === index
                              ? { ...item, name: event.target.value }
                              : item
                          )
                        )
                      }
                      placeholder={`Part ${index + 1} name`}
                      className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                    />
                    <select
                      value={row.partType}
                      onChange={(event) =>
                        setSplitRows((prev) =>
                          prev.map((item, itemIndex) =>
                            itemIndex === index
                              ? { ...item, partType: event.target.value }
                              : item
                          )
                        )
                      }
                      className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                    >
                      <option value="manager">manager</option>
                      <option value="firefighter">firefighter</option>
                      <option value="exile">exile</option>
                      <option value="custom">custom</option>
                    </select>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    setSplitRows((prev) => [
                      ...prev,
                      { name: "", partType: "custom" },
                    ])
                  }
                  className="text-sm text-indigo-600"
                >
                  Add another part
                </button>
                <input
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder="Optional note"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-full px-4 py-2 text-sm font-semibold bg-slate-900 text-white"
                >
                  Split part
                </button>
              </form>
            )}

            {transform === "fade" && (
              <form
                className="mt-4 space-y-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  void runFade(selected);
                }}
              >
                <p className="text-sm text-slate-600">
                  Fade this part out of the active binder. You can restore it
                  from the Graveyard.
                </p>
                <input
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder="Optional note"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-full px-4 py-2 text-sm font-semibold bg-slate-900 text-white"
                >
                  Fade away
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
