"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Archive, Search, X } from "lucide-react";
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

function partTypeLabel(entry: DecryptedPartsBankEntry): string {
  if (entry.partType === "custom" && entry.customPartType) {
    return entry.customPartType;
  }
  return entry.partType || "custom";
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

export default function DashboardPartsBank() {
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
        setError("Unlock your vault to browse decrypted Parts Bank entries.");
      } else {
        setError(
          err instanceof Error ? err.message : "Could not load Parts Bank"
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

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
      toast.success("Restored to the active Parts Bank.");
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
        `Permanently delete ${entry.name} from the Parts Bank? Parts already on maps stay put.`
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      await deletePartsBankEntry(entry.partId);
      toast.success("Permanently deleted from the Parts Bank.");
      setSelectedId(null);
      await refresh();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not delete bank entry"
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mb-12" data-dashboard-parts-bank>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-2xl font-semibold leading-none text-slate-900 dark:text-white">
            Parts Bank
          </h2>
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
                : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200"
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
                : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200"
            }`}
            data-parts-bank-graveyard
          >
            Graveyard
          </button>
        </div>
      </div>

      <div className="rounded-[24px] border border-slate-200/80 dark:border-slate-800/60 bg-white/90 dark:bg-slate-950/40 shadow-[0_20px_50px_rgba(15,23,42,0.08)] p-4 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-4">
          <label className="relative block w-full sm:max-w-sm">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search by name or type"
              className="w-full rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-white outline-none"
            />
          </label>
          <div
            className="flex flex-wrap gap-2"
            role="group"
            aria-label="Sort Parts Bank"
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
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        {view === "active" && checkedIds.length > 0 && (
          <div
            className="mb-4 flex flex-col gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 p-3 sm:flex-row sm:items-center sm:justify-between"
            data-parts-bank-action-bar
          >
            <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
              {checkedIds.length} selected
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setImportMode("light")}
                aria-pressed={importMode === "light"}
                className={`rounded-full px-3 py-1.5 text-xs font-medium ${
                  importMode === "light"
                    ? "bg-slate-900 text-white"
                    : "bg-white text-slate-700 border border-slate-200"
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
                    : "bg-white text-slate-700 border border-slate-200"
                }`}
              >
                Full
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void startWorkspace()}
                className="rounded-full px-3 py-1.5 text-xs font-semibold text-white bg-indigo-600 disabled:opacity-50"
              >
                Start workspace ({checkedIds.length})
              </button>
              <button
                type="button"
                disabled={busy || checkedIds.length < 2}
                onClick={openMerge}
                className="rounded-full px-3 py-1.5 text-xs font-semibold bg-white border border-slate-200 text-slate-800 disabled:opacity-50"
              >
                Merge ({checkedIds.length})
              </button>
            </div>
          </div>
        )}

        {loading && (
          <p className="text-sm text-slate-500 dark:text-slate-400">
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
            <div className="rounded-full bg-slate-100 dark:bg-slate-900/60 p-4">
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
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {visible.map((entry) => {
              const maps = mapsFor(entry);
              return (
                <article
                  key={entry.partId}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4 flex flex-col gap-3"
                  data-parts-bank-entry={entry.name}
                >
                  <div className="flex items-start gap-3">
                    {view === "active" && (
                      <input
                        type="checkbox"
                        checked={checkedIds.includes(entry.partId)}
                        onChange={() => toggleChecked(entry.partId)}
                        aria-label={`Select ${entry.name}`}
                        className="mt-4"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => setSelectedId(entry.partId)}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left"
                    >
                      {entry.image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={entry.image}
                          alt=""
                          className="w-12 h-12 rounded-full object-cover"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-full flex items-center justify-center text-sm font-semibold bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-white">
                          {(entry.name || "?").slice(0, 1).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <h3 className="font-semibold truncate text-slate-900 dark:text-white">
                          {entry.name}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {partTypeLabel(entry)} ·{" "}
                          {entry.appearanceCount === 1
                            ? "1 map"
                            : `${entry.appearanceCount} maps`}
                          {view === "graveyard" ? ` · ${entry.status.toLowerCase()}` : ""}
                        </p>
                      </div>
                    </button>
                  </div>
                  {maps.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {maps.map((map) => (
                        <Link
                          key={map.id}
                          href={`/workspace/${map.id}`}
                          className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
                        >
                          {map.title}
                        </Link>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500">Not on a map yet</p>
                  )}
                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => setSelectedId(entry.partId)}
                      className="text-sm font-medium text-indigo-600 dark:text-indigo-300"
                    >
                      View profile
                    </button>
                    {view === "graveyard" && entry.status === "FADED" && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void runRestore(entry)}
                        className="text-sm font-medium text-slate-700 dark:text-slate-200"
                      >
                        Restore
                      </button>
                    )}
                    {view === "graveyard" && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void runPermanentDelete(entry)}
                        className="text-sm font-medium text-rose-600"
                      >
                        Permanently delete
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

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
                  Fade this part out of the active bank. You can restore it from
                  the Graveyard.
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
