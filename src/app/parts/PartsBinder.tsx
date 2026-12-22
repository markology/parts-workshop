"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Search, X } from "lucide-react";
import { toast } from "react-hot-toast";
import {
  createPartsBankPart,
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
  setPartsBankMood,
  setPartsBankPinned,
  shiftPartsBankEntry,
  splitPartsBankEntry,
  type DecryptedPartsBankEntry,
  type PartsBankImportMode,
  type PartsBankSort,
} from "@/lib/partsBank";
import PartInspectModal from "./PartInspectModal";
import PartMoodCard from "./PartMoodCard";

type RoleFilter = "all" | "protectors" | "exiles" | "archived";
type TransformMode = "role" | "mood" | "merge" | "split" | null;

type PartsBinderProps = {
  variant?: "page" | "overlay";
  onClose?: () => void;
};

function isProtector(entry: DecryptedPartsBankEntry): boolean {
  const role = `${entry.partType || ""} ${entry.customPartType || ""}`.toLowerCase();
  return (
    role.includes("manager") ||
    role.includes("firefighter") ||
    role.includes("protector")
  );
}

function isExile(entry: DecryptedPartsBankEntry): boolean {
  const role = `${entry.partType || ""} ${entry.customPartType || ""}`.toLowerCase();
  return role.includes("exile");
}

export default function PartsBinder({
  variant = "page",
  onClose,
}: PartsBinderProps) {
  const router = useRouter();
  const [entries, setEntries] = useState<DecryptedPartsBankEntry[]>([]);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<PartsBankSort>("recent");
  const [filter, setFilter] = useState<RoleFilter>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [flippedIds, setFlippedIds] = useState<string[]>([]);
  const [importMode, setImportMode] = useState<PartsBankImportMode>("light");
  const [busy, setBusy] = useState(false);
  const [transform, setTransform] = useState<TransformMode>(null);
  const [roleName, setRoleName] = useState("");
  const [roleType, setRoleType] = useState("custom");
  const [roleCustomType, setRoleCustomType] = useState("");
  const [note, setNote] = useState("");
  const [inspectFlipped, setInspectFlipped] = useState(false);
  const [mergeName, setMergeName] = useState("");
  const [mergeType, setMergeType] = useState("custom");
  const [mergeCustomType, setMergeCustomType] = useState("");
  const [mergeIds, setMergeIds] = useState<string[]>([]);
  const [splitRows, setSplitRows] = useState([
    { name: "", partType: "custom" },
    { name: "", partType: "custom" },
  ]);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    setLocked(false);
    try {
      setEntries(await listPartsBank());
    } catch (err) {
      if (err instanceof PartsBankVaultLockedError) {
        setLocked(true);
        setError("Unlock your vault to browse decrypted parts.");
      } else {
        setError(err instanceof Error ? err.message : "Could not load parts");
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
      if (searchOpen) {
        setSearchOpen(false);
        if (!query.trim()) setQuery("");
        return;
      }
      if (transform) {
        setTransform(null);
        return;
      }
      if (selectedId) {
        setSelectedId(null);
        setInspectFlipped(false);
        return;
      }
      if (variant === "overlay") onClose?.();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose, query, searchOpen, selectedId, transform, variant]);

  useEffect(() => {
    if (searchOpen) searchInputRef.current?.focus();
  }, [searchOpen]);

  const scoped = useMemo(() => {
    if (filter === "archived") {
      return entries.filter((entry) => !isActiveBankStatus(entry.status));
    }
    const active = entries.filter((entry) => isActiveBankStatus(entry.status));
    if (filter === "protectors") return active.filter(isProtector);
    if (filter === "exiles") return active.filter(isExile);
    return active;
  }, [entries, filter]);

  const visible = useMemo(
    () => filterAndSortPartsBank(scoped, query, sort),
    [scoped, query, sort]
  );

  const selected = entries.find((entry) => entry.partId === selectedId) ?? null;
  const selectionMode = filter !== "archived" && checkedIds.length > 0;
  const activeEntries = entries.filter((entry) => isActiveBankStatus(entry.status));
  const filterCounts: Record<RoleFilter, number> = {
    all: activeEntries.length,
    protectors: activeEntries.filter(isProtector).length,
    exiles: activeEntries.filter(isExile).length,
    archived: entries.filter((entry) => !isActiveBankStatus(entry.status)).length,
  };
  const sortLabel =
    PARTS_BANK_SORT_OPTIONS.find((option) => option.id === sort)?.label ?? "Recent";

  const toggleChecked = (partId: string) => {
    setCheckedIds((prev) =>
      prev.includes(partId)
        ? prev.filter((id) => id !== partId)
        : [...prev, partId]
    );
  };

  const toggleFlip = (partId: string) => {
    setFlippedIds((prev) =>
      prev.includes(partId)
        ? prev.filter((id) => id !== partId)
        : [...prev, partId]
    );
  };

  const openFocus = (partId: string) => {
    router.push(`/parts/${partId}/focus`);
  };

  const openMerge = (ids: string[]) => {
    const sources = entries.filter((entry) => ids.includes(entry.partId));
    setMergeIds(ids);
    setMergeName(sources.map((entry) => entry.name).filter(Boolean).join(" + "));
    setMergeType(sources[0]?.partType || "custom");
    setMergeCustomType(sources[0]?.customPartType || "");
    setNote("");
    setSelectedId(null);
    setTransform("merge");
  };

  const createWorkspace = async (ids = checkedIds) => {
    setBusy(true);
    try {
      const created = await createWorkspaceFromBankParts(ids, importMode);
      router.push(`/workspace/${created.id}`);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not create workspace"
      );
      setBusy(false);
    }
  };

  const createNewPart = async () => {
    setBusy(true);
    try {
      const partId = await createPartsBankPart({ name: "New part" });
      await refresh();
      setSelectedId(partId);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not create part");
    } finally {
      setBusy(false);
    }
  };

  const togglePin = async (entry: DecryptedPartsBankEntry) => {
    setBusy(true);
    try {
      await setPartsBankPinned(entry.partId, !entry.pinned);
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update pin");
    } finally {
      setBusy(false);
    }
  };

  const saveRole = async () => {
    if (!selected) return;
    setBusy(true);
    try {
      await shiftPartsBankEntry(selected.partId, {
        name: roleName || selected.name,
        partType: roleType,
        customPartType: roleCustomType,
        note,
      });
      toast.success("Saved the role.");
      setTransform(null);
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save role");
    } finally {
      setBusy(false);
    }
  };

  const saveMood = async (input: { moodTheme: string; imageUrl: string }) => {
    if (!selected) return;
    setBusy(true);
    try {
      await setPartsBankMood(selected.partId, {
        moodTheme: input.moodTheme,
        imageUrl: input.imageUrl.trim(),
      });
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save mood");
    } finally {
      setBusy(false);
    }
  };

  const runMerge = async () => {
    setBusy(true);
    try {
      await mergePartsBankEntries(mergeIds, {
        name: mergeName,
        partType: mergeType,
        customPartType: mergeCustomType,
        note,
      });
      toast.success("Merged into one part.");
      setCheckedIds([]);
      setMergeIds([]);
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
      toast.success("Split into new parts.");
      setTransform(null);
      setSelectedId(null);
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not split part");
    } finally {
      setBusy(false);
    }
  };

  const runArchive = async (entry: DecryptedPartsBankEntry) => {
    setBusy(true);
    try {
      await fadePartsBankEntry(entry.partId, note);
      toast.success("Archived. You can restore it later.");
      setSelectedId(null);
      setCheckedIds((prev) => prev.filter((id) => id !== entry.partId));
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not archive part");
    } finally {
      setBusy(false);
    }
  };

  const runRestore = async (entry: DecryptedPartsBankEntry) => {
    setBusy(true);
    try {
      await restorePartsBankEntry(entry.partId);
      toast.success("Restored.");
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
        `Permanently delete ${entry.name}? Parts already on maps stay put.`
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      await deletePartsBankEntry(entry.partId);
      toast.success("Permanently deleted.");
      setSelectedId(null);
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete part");
    } finally {
      setBusy(false);
    }
  };

  const filters: Array<{ id: RoleFilter; label: string }> = [
    { id: "all", label: "All" },
    { id: "protectors", label: "Protectors" },
    { id: "exiles", label: "Exiles" },
    { id: "archived", label: "Archived" },
  ];

  return (
    <section
      data-parts-binder
      className={selectionMode ? "pb-44" : undefined}
    >
      <div className="mb-6 flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
          <div className="min-w-[9.5rem] shrink-0">
            {variant === "overlay" ? (
              <button
                type="button"
                onClick={onClose}
                className="hover:text-[#3f3a34]"
                style={{
                  fontSize: 11.5,
                  fontWeight: 600,
                  letterSpacing: "0.08em",
                  color: "#8B857B",
                }}
                aria-label="Close Parts Binder"
                data-parts-binder-close
              >
                ← WORKSPACES
              </button>
            ) : (
              <Link
                href="/dashboard"
                className="hover:text-[#3f3a34]"
                style={{
                  fontSize: 11.5,
                  fontWeight: 600,
                  letterSpacing: "0.08em",
                  color: "#8B857B",
                }}
                data-parts-binder-back
              >
                ← WORKSPACES
              </Link>
            )}
            <h1
              className="mt-1"
              style={{
                fontSize: 26,
                fontWeight: 600,
                letterSpacing: "-0.02em",
                color: "#1C1A17",
              }}
            >
              Your Parts
            </h1>
          </div>
          <div className="ml-auto flex items-center gap-2 pt-1">
            {searchOpen || query ? (
              <input
                ref={searchInputRef}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onBlur={() => {
                  if (!query.trim()) setSearchOpen(false);
                }}
                placeholder="Search parts..."
                className="w-[170px] max-w-[min(170px,calc(100vw-8.5rem))] rounded-full border border-[rgba(30,28,24,0.10)] bg-white/70 px-[13px] py-[7px] text-sm text-[#3f3a34] outline-none"
                data-parts-search-input
              />
            ) : (
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-full border border-[rgba(30,28,24,0.10)] bg-white/50 px-[13px] py-[7px] text-sm text-[#6b645c]"
                data-parts-search
              >
                <Search className="h-3.5 w-3.5" />
                Search
              </button>
            )}
            <label className="relative">
              <span className="sr-only">Sort parts</span>
              <select
                value={sort}
                onChange={(event) => setSort(event.target.value as PartsBankSort)}
                className="appearance-none bg-transparent py-[7px] pr-4 text-sm text-[#6b645c] outline-none"
                aria-label="Sort parts"
                data-parts-sort
              >
                {PARTS_BANK_SORT_OPTIONS.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
              <span className="pointer-events-none absolute right-0 top-1/2 -translate-y-1/2 text-xs text-[#8a837a]">
                ▾
              </span>
            </label>
            <span className="sr-only">{sortLabel}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1" role="group" aria-label="Role filters">
            {filters.map((item) => {
              const active = filter === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setFilter(item.id);
                    setCheckedIds([]);
                  }}
                  aria-pressed={active}
                  className="rounded-full px-3 py-1.5 text-sm"
                  style={{
                    background: active ? "#FFFFFF" : "transparent",
                    border: active
                      ? "1px solid rgba(30,28,24,0.14)"
                      : "1px solid transparent",
                    boxShadow: active ? "0 2px 6px rgba(0,0,0,0.06)" : "none",
                    color: active ? "#2a2622" : "#8a837a",
                  }}
                  data-parts-filter={item.id}
                >
                  {item.label}{" "}
                  <span className="text-[#b0a89e]">{filterCounts[item.id]}</span>
                </button>
              );
            })}
          </div>
          <p
            className="hidden text-[#8a837a] md:block"
            style={{ fontSize: 12.5 }}
          >
            Click a card to open · Drag one card onto another to merge
          </p>
        </div>
      </div>

      {loading && <p className="text-sm text-slate-600">Decrypting saved parts…</p>}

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

      {!loading && !error && visible.length === 0 && filter === "archived" && (
        <p className="py-10 text-center text-sm text-slate-600">
          No archived parts yet.
        </p>
      )}

      {!loading && !error && (visible.length > 0 || filter !== "archived") && (
        <div
          className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4 md:gap-5"
          data-parts-card-grid
        >
          {visible.map((entry) => (
            <PartMoodCard
              key={entry.partId}
              entry={entry}
              flipped={flippedIds.includes(entry.partId)}
              selected={checkedIds.includes(entry.partId)}
              dropTarget={dropTargetId === entry.partId}
              dragging={dragId === entry.partId}
              showActions={filter !== "archived"}
              onOpen={() => {
                setSelectedId(entry.partId);
                setInspectFlipped(false);
              }}
              onFlip={() => toggleFlip(entry.partId)}
              onTogglePin={() => void togglePin(entry)}
              onToggleWorkspace={() => toggleChecked(entry.partId)}
              onDragStart={
                filter === "archived" ? undefined : () => setDragId(entry.partId)
              }
              onDragEnd={() => {
                setDragId(null);
                setDropTargetId(null);
              }}
              onDragOver={(event) => {
                if (!dragId || dragId === entry.partId || filter === "archived") {
                  return;
                }
                event.preventDefault();
                setDropTargetId(entry.partId);
              }}
              onDrop={(event) => {
                event.preventDefault();
                const sourceId = dragId || event.dataTransfer.getData("text/plain");
                setDropTargetId(null);
                setDragId(null);
                if (!sourceId || sourceId === entry.partId) return;
                openMerge([sourceId, entry.partId]);
              }}
            />
          ))}
          {filter !== "archived" && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void createNewPart()}
              className="flex h-[248px] w-full flex-col items-center justify-center gap-2 text-[#6b645c] disabled:opacity-50"
              style={{
                borderRadius: 18,
                border: "1.5px dashed rgba(30,28,24,0.22)",
                background: "transparent",
              }}
              data-parts-new
            >
              <span className="text-2xl leading-none">+</span>
              <span className="text-sm font-medium">New Part</span>
            </button>
          )}
        </div>
      )}

      {selectionMode && (
        <div
          className="fixed bottom-6 left-1/2 z-[60] flex w-[min(100%-1.5rem,42rem)] -translate-x-1/2 flex-wrap items-center justify-center gap-2 rounded-full border border-slate-200 bg-white/95 px-3 py-2 shadow-[0_18px_40px_rgba(15,23,42,0.18)]"
          data-parts-bank-action-dock
        >
          <button
            type="button"
            onClick={() => setImportMode("light")}
            aria-pressed={importMode === "light"}
            className={`rounded-full px-3 py-1.5 text-xs font-medium ${
              importMode === "light" ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700"
            }`}
          >
            Light
          </button>
          <button
            type="button"
            onClick={() => setImportMode("full")}
            aria-pressed={importMode === "full"}
            className={`rounded-full px-3 py-1.5 text-xs font-medium ${
              importMode === "full" ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700"
            }`}
          >
            Full
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void createWorkspace()}
            className="rounded-full bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
          >
            Create Workspace ({checkedIds.length}) →
          </button>
          {checkedIds.length >= 2 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => openMerge(checkedIds)}
              className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800"
            >
              Merge Parts
            </button>
          )}
          <button
            type="button"
            onClick={() => setCheckedIds([])}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100"
            aria-label="Clear"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {selected && (
        <PartInspectModal
          entry={selected}
          selected={checkedIds.includes(selected.partId)}
          busy={busy}
          flipped={inspectFlipped}
          onFlip={() => setInspectFlipped((value) => !value)}
          onClose={() => {
            setSelectedId(null);
            setInspectFlipped(false);
            setTransform(null);
          }}
          onOpenFocus={() => openFocus(selected.partId)}
          onToggleWorkspace={() => toggleChecked(selected.partId)}
          onTogglePin={() => void togglePin(selected)}
          onArchive={() => void runArchive(selected)}
          onRestore={() => void runRestore(selected)}
          onPermanentDelete={() => void runPermanentDelete(selected)}
          onSaveMood={saveMood}
          onOpenRole={() => {
            setRoleName(selected.name);
            setRoleType(selected.partType || "custom");
            setRoleCustomType(selected.customPartType || "");
            setNote("");
            setTransform("role");
          }}
          onOpenSplit={() => {
            setSplitRows([
              { name: "", partType: selected.partType || "custom" },
              { name: "", partType: selected.partType || "custom" },
            ]);
            setNote("");
            setTransform("split");
          }}
          roleForm={
            transform === "role" ? (
              <form
                className="mt-4 space-y-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  void saveRole();
                }}
              >
                <input
                  value={roleName}
                  onChange={(event) => setRoleName(event.target.value)}
                  placeholder="Name"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
                <select
                  value={roleType}
                  onChange={(event) => setRoleType(event.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                >
                  <option value="manager">manager</option>
                  <option value="firefighter">firefighter</option>
                  <option value="exile">exile</option>
                  <option value="custom">custom</option>
                </select>
                {roleType === "custom" && (
                  <input
                    value={roleCustomType}
                    onChange={(event) => setRoleCustomType(event.target.value)}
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
                  disabled={busy}
                  className="rounded-full bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
                >
                  Save Role
                </button>
              </form>
            ) : null
          }
          splitForm={
            transform === "split" ? (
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
                  type="submit"
                  disabled={busy}
                  className="rounded-full bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
                >
                  Split Part
                </button>
              </form>
            ) : null
          }
        />
      )}

      {transform === "merge" && (
        <div className="fixed inset-0 z-[95] flex items-end justify-center p-0 sm:items-center sm:p-6">
          <button
            type="button"
            className="absolute inset-0 bg-black/40"
            aria-label="Close Merge Parts"
            onClick={() => {
              setTransform(null);
              setMergeIds([]);
            }}
          />
          <form
            className="relative w-full space-y-3 rounded-t-3xl bg-white p-5 shadow-2xl sm:max-w-md sm:rounded-3xl"
            data-parts-merge-modal
            onSubmit={(event) => {
              event.preventDefault();
              void runMerge();
            }}
          >
            <h3 className="text-xl font-semibold text-slate-900">Merge Parts</h3>
            <p className="text-sm text-slate-600">
              {entries
                .filter((entry) => mergeIds.includes(entry.partId))
                .map((entry) => entry.name)
                .join(" + ")}
            </p>
            <input
              value={mergeName}
              onChange={(event) => setMergeName(event.target.value)}
              placeholder="Unified name"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
            <input
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Optional note"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setTransform(null);
                  setMergeIds([]);
                }}
                className="rounded-full bg-slate-100 px-4 py-2 text-sm font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy || mergeIds.length < 2}
                className="rounded-full bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
              >
                Merge Parts
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
