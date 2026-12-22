"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Archive, Search, Trash2, X } from "lucide-react";
import { toast } from "react-hot-toast";
import { listCanvasMaps } from "@/lib/canvasAdapter/client";
import {
  deletePartsBankEntry,
  filterAndSortPartsBank,
  listPartsBank,
  PARTS_BANK_SORT_OPTIONS,
  PartsBankVaultLockedError,
  type DecryptedPartsBankEntry,
  type PartsBankSort,
} from "@/lib/partsBank";

type MapLink = {
  id: string;
  title: string;
};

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
  const [entries, setEntries] = useState<DecryptedPartsBankEntry[]>([]);
  const [mapsById, setMapsById] = useState<Record<string, MapLink>>({});
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<PartsBankSort>("recent");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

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

  const visible = useMemo(
    () => filterAndSortPartsBank(entries, query, sort),
    [entries, query, sort]
  );

  const selected = entries.find((entry) => entry.partId === selectedId) ?? null;

  const mapsFor = (entry: DecryptedPartsBankEntry): MapLink[] =>
    (entry.mapIds ?? [])
      .map((id) => mapsById[id] ?? { id, title: "Untitled Map" })
      .sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base" }));

  const handleDelete = async (entry: DecryptedPartsBankEntry) => {
    setBusyId(entry.partId);
    try {
      await deletePartsBankEntry(entry.partId);
      setEntries((prev) => prev.filter((item) => item.partId !== entry.partId));
      if (selectedId === entry.partId) setSelectedId(null);
      toast.success("Removed from Parts Bank. Parts already on maps stay put.");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not delete bank entry"
      );
    } finally {
      setBusyId(null);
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
            {entries.length} {entries.length === 1 ? "part" : "parts"}
          </span>
        </div>
        <p className="text-sm text-slate-600 dark:text-slate-300 max-w-xl">
          Named parts from every map autosave here as one encrypted profile you
          can reuse.
        </p>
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
              No saved parts yet. Name a part on a map and it will appear here
              after that map autosaves.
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
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(entry)}
                      disabled={busyId === entry.partId}
                      className="rounded-full p-2 text-slate-500 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/20"
                      aria-label={`Delete ${entry.name} from Parts Bank`}
                    >
                      <Trash2 className="w-4 h-4" />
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
                  <button
                    type="button"
                    onClick={() => setSelectedId(entry.partId)}
                    className="self-start text-sm font-medium text-indigo-600 dark:text-indigo-300"
                  >
                    View profile
                  </button>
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
            onClick={() => setSelectedId(null)}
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
                onClick={() => setSelectedId(null)}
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
            </dl>
          </div>
        </div>
      )}
    </section>
  );
}
