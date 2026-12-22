"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Plus, Search, X } from "lucide-react";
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
import PartMoodCard from "./PartMoodCard";
import { MOOD_THEMES, partImageSrc } from "./moodThemes";

type RoleFilter = "all" | "protectors" | "exiles" | "archived";
type TransformMode = "role" | "mood" | "merge" | "split" | null;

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
  const [moodTheme, setMoodTheme] = useState("sunrise");
  const [imageUrl, setImageUrl] = useState("");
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
      if (transform) {
        setTransform(null);
        return;
      }
      if (selectedId) {
        setSelectedId(null);
        return;
      }
      if (variant === "overlay") onClose?.();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose, selectedId, transform, variant]);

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

  const saveMood = async () => {
    if (!selected) return;
    setBusy(true);
    try {
      await setPartsBankMood(selected.partId, {
        moodTheme,
        imageUrl: imageUrl.trim(),
      });
      toast.success("Saved mood and art.");
      setTransform(null);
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
      <div className="mb-5 flex flex-col gap-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            {variant === "overlay" ? (
              <button
                type="button"
                onClick={onClose}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700"
                aria-label="Close Parts Binder"
                data-parts-binder-close
              >
                <X className="h-5 w-5" />
              </button>
            ) : (
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700"
                data-parts-binder-back
              >
                <ArrowLeft className="h-4 w-4" />
                Workspaces
              </Link>
            )}
            <h1 className="text-2xl font-semibold leading-none text-slate-900">
              Parts
            </h1>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void createNewPart()}
            className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-3.5 py-2 text-sm font-semibold text-white disabled:opacity-50"
            data-parts-new
          >
            <Plus className="h-4 w-4" />
            New Part
          </button>
        </div>

        <div className="flex flex-wrap gap-2" role="group" aria-label="Role filters">
          {filters.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setFilter(item.id);
                setCheckedIds([]);
              }}
              aria-pressed={filter === item.id}
              className={`rounded-full px-3 py-1.5 text-xs font-medium ${
                filter === item.id
                  ? "bg-slate-900 text-white"
                  : "bg-white text-slate-700"
              }`}
              data-parts-filter={item.id}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <label className="relative block w-full sm:max-w-xs">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search"
              className="w-full rounded-full border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 outline-none"
            />
          </label>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Sort parts">
            {PARTS_BANK_SORT_OPTIONS.map((option) => (
              <button
                key={option.id}
                type="button"
                onClick={() => setSort(option.id)}
                aria-pressed={sort === option.id}
                className={`rounded-full px-3 py-1.5 text-xs font-medium ${
                  sort === option.id
                    ? "bg-slate-900 text-white"
                    : "bg-white/80 text-slate-600"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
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

      {!loading && !error && visible.length === 0 && (
        <p className="py-10 text-center text-sm text-slate-600">
          {filter === "archived"
            ? "No archived parts yet."
            : "No parts here yet. Create a New Part or name a part on a map."}
        </p>
      )}

      {!loading && !error && visible.length > 0 && (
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
              onOpen={() => setSelectedId(entry.partId)}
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
        <div className="fixed inset-0 z-[90] flex items-end justify-center p-0 sm:items-center sm:p-6">
          <button
            type="button"
            className="absolute inset-0 bg-black/40"
            aria-label="Close part"
            onClick={() => {
              setSelectedId(null);
              setTransform(null);
            }}
          />
          <div
            className="relative max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:max-w-xl sm:rounded-3xl"
            data-parts-bank-detail
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h3 className="text-xl font-semibold text-slate-900">{selected.name}</h3>
                <p className="text-sm text-slate-500">{partTypeLabel(selected)}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedId(null);
                  setTransform(null);
                }}
                className="rounded-full p-2 hover:bg-slate-100"
                aria-label="Close part"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mx-auto mb-4 w-full max-w-[320px]">
              <PartMoodCard
                entry={selected}
                showActions={false}
                onOpen={() => undefined}
              />
            </div>

            {isActiveBankStatus(selected.status) && (
              <div className="grid grid-cols-2 gap-2" data-parts-bank-transform>
                <button
                  type="button"
                  onClick={() => openFocus(selected.partId)}
                  className="col-span-2 rounded-full bg-slate-900 px-3 py-2 text-sm font-semibold text-white"
                  data-parts-open-focus
                >
                  Open Focus Session
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRoleName(selected.name);
                    setRoleType(selected.partType || "custom");
                    setRoleCustomType(selected.customPartType || "");
                    setNote("");
                    setTransform("role");
                  }}
                  className="rounded-full bg-slate-100 px-3 py-2 text-sm font-medium"
                >
                  Role
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMoodTheme(selected.moodTheme || "sunrise");
                    setImageUrl(partImageSrc(selected) || "");
                    setTransform("mood");
                  }}
                  className="rounded-full bg-slate-100 px-3 py-2 text-sm font-medium"
                >
                  Mood / Art
                </button>
                <button
                  type="button"
                  onClick={() => void togglePin(selected)}
                  className="rounded-full bg-slate-100 px-3 py-2 text-sm font-medium"
                >
                  {selected.pinned ? "Pinned" : "Pin to Dashboard"}
                </button>
                <button
                  type="button"
                  onClick={() => toggleChecked(selected.partId)}
                  className="rounded-full bg-slate-100 px-3 py-2 text-sm font-medium"
                >
                  {checkedIds.includes(selected.partId) ? "✓ Selected" : "+ Workspace"}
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
                  className="rounded-full bg-slate-100 px-3 py-2 text-sm font-medium"
                >
                  Split Part
                </button>
                <button
                  type="button"
                  onClick={() => void runArchive(selected)}
                  className="rounded-full bg-slate-100 px-3 py-2 text-sm font-medium"
                >
                  Archive
                </button>
              </div>
            )}

            {!isActiveBankStatus(selected.status) && (
              <div className="flex flex-wrap gap-2">
                {selected.status === "FADED" && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void runRestore(selected)}
                    className="rounded-full bg-slate-900 px-3 py-2 text-sm font-medium text-white"
                  >
                    Restore
                  </button>
                )}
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

            <div className="mt-5">
              <h4 className="mb-2 text-sm font-semibold text-slate-900">
                Transformation history
              </h4>
              <div className="space-y-2" data-parts-bank-history>
                {(selected.history ?? []).length === 0 && (
                  <p className="text-sm text-slate-500">No transformations yet.</p>
                )}
                {(selected.history ?? []).map((item, index) => (
                  <div
                    key={`${item.at}-${index}`}
                    className="rounded-xl bg-slate-50 px-3 py-2"
                  >
                    <p className="text-sm text-slate-800">{item.summary}</p>
                    {item.note && (
                      <p className="mt-1 text-xs text-slate-500">{item.note}</p>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {transform === "role" && (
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
            )}

            {transform === "mood" && (
              <form
                className="mt-4 space-y-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  void saveMood();
                }}
              >
                <div className="grid grid-cols-5 gap-2">
                  {MOOD_THEMES.map((theme) => (
                    <button
                      key={theme.id}
                      type="button"
                      onClick={() => setMoodTheme(theme.id)}
                      className={`h-10 rounded-xl ${
                        moodTheme === theme.id ? "ring-2 ring-slate-900" : ""
                      }`}
                      style={{ background: theme.surface }}
                      aria-label={theme.label}
                    />
                  ))}
                </div>
                <input
                  value={imageUrl}
                  onChange={(event) => setImageUrl(event.target.value)}
                  placeholder="Image URL"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
                <input
                  type="file"
                  accept="image/*"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = () => {
                      if (typeof reader.result === "string") {
                        setImageUrl(reader.result);
                      }
                    };
                    reader.readAsDataURL(file);
                  }}
                  className="w-full text-sm"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-full bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
                >
                  Save Mood / Art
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
                  type="submit"
                  disabled={busy}
                  className="rounded-full bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
                >
                  Split Part
                </button>
              </form>
            )}
          </div>
        </div>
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
