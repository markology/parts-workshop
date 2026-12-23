"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import {
  createWorkspaceFromBankParts,
  filterAndSortPartsBank,
  isActiveBankStatus,
  listPartsBank,
  PARTS_BANK_SORT_OPTIONS,
  PartsBankVaultLockedError,
  workspaceHistoryChoice,
  type DecryptedPartsBankEntry,
  type PartsBankImportMode,
  type PartsBankSort,
} from "@/lib/partsBank";
import PartsNodeGrid from "./PartsNodeGrid";
import "./partsNodes.css";

type RoleFilter = "all" | "protectors" | "exiles" | "archived";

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
  const canSelect = variant === "page";
  const [entries, setEntries] = useState<DecryptedPartsBankEntry[]>([]);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<PartsBankSort>("recent");
  const [filter, setFilter] = useState<RoleFilter>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [historyMode, setHistoryMode] = useState<PartsBankImportMode>("full");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true);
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
    void refresh(true);
  }, [refresh]);

  const beginSelecting = useCallback((partId?: string) => {
    setSelecting(true);
    setCreateError(null);
    setHistoryMode("full");
    if (partId) {
      setSelectedIds((prev) => (prev.includes(partId) ? prev : [...prev, partId]));
    }
  }, []);

  const cancelSelecting = useCallback(() => {
    setSelecting(false);
    setSelectedIds([]);
    setCreateError(null);
    setCreating(false);
    setHistoryMode("full");
  }, []);

  useEffect(() => {
    if (!canSelect) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("new") === "1") {
      beginSelecting();
      params.delete("new");
      const next = params.toString();
      window.history.replaceState(
        null,
        "",
        next ? `${window.location.pathname}?${next}` : window.location.pathname
      );
    }
  }, [beginSelecting, canSelect]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (searchOpen) {
        setSearchOpen(false);
        if (!query.trim()) setQuery("");
        return;
      }
      if (selecting) {
        cancelSelecting();
        return;
      }
      if (variant === "overlay") onClose?.();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [cancelSelecting, onClose, query, searchOpen, selecting, variant]);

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

  const activeEntries = entries.filter((entry) => isActiveBankStatus(entry.status));
  const filterCounts: Record<RoleFilter, number> = {
    all: activeEntries.length,
    protectors: activeEntries.filter(isProtector).length,
    exiles: activeEntries.filter(isExile).length,
    archived: entries.filter((entry) => !isActiveBankStatus(entry.status)).length,
  };
  const sortLabel =
    PARTS_BANK_SORT_OPTIONS.find((option) => option.id === sort)?.label ?? "Recent";

  const filters: Array<{ id: RoleFilter; label: string }> = [
    { id: "all", label: "All" },
    { id: "protectors", label: "Protectors" },
    { id: "exiles", label: "Exiles" },
    { id: "archived", label: "Archived" },
  ];

  const historyCopy = workspaceHistoryChoice(historyMode);
  const selectedCount = selectedIds.length;

  const toggleSelected = (partId: string) => {
    const entry = entries.find((item) => item.partId === partId);
    if (!entry || !isActiveBankStatus(entry.status)) return;
    setSelectedIds((prev) =>
      prev.includes(partId)
        ? prev.filter((id) => id !== partId)
        : [...prev, partId]
    );
  };

  const createWorkspace = async () => {
    if (creating || selectedIds.length === 0) return;
    setCreating(true);
    setCreateError(null);
    try {
      const created = await createWorkspaceFromBankParts(selectedIds, historyMode);
      router.push(`/workspace/${created.id}`);
    } catch (err) {
      setCreateError(
        err instanceof Error ? err.message : "Could not create workspace"
      );
      setCreating(false);
    }
  };

  return (
    <section data-parts-binder>
      {variant === "overlay" ? (
        <button
          type="button"
          onClick={onClose}
          className="parts-collection-back hover:opacity-80"
          aria-label="Close Parts Binder"
          data-parts-binder-close
        >
          ← Workspaces
        </button>
      ) : (
        <Link
          href="/dashboard"
          className="parts-collection-back hover:opacity-80"
          data-parts-binder-back
        >
          ← Workspaces
        </Link>
      )}
      <h1 className="parts-collection-title" data-parts-collection-title>
        Parts Collection
      </h1>

      <div
        className={`parts-collection-bar${selecting ? " is-selecting" : ""}`}
        data-parts-collection-bar
      >
        <div
          className="parts-collection-filters"
          role="group"
          aria-label="Role filters"
        >
          {filters.map((item) => {
            const active = filter === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setFilter(item.id)}
                aria-pressed={active}
                className="rounded-full px-3 py-1.5 text-sm"
                style={{
                  background: active ? "var(--parts-canvas-tab)" : "transparent",
                  color: active
                    ? "var(--parts-canvas-ink)"
                    : "var(--parts-canvas-muted)",
                }}
                data-parts-filter={item.id}
              >
                {item.label}{" "}
                <span style={{ color: "var(--parts-canvas-muted)" }}>
                  {filterCounts[item.id]}
                </span>
              </button>
            );
          })}
        </div>
        <div className="parts-collection-tools">
          {searchOpen || query ? (
            <input
              ref={searchInputRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onBlur={() => {
                if (!query.trim()) setSearchOpen(false);
              }}
              placeholder="Search parts..."
              className="w-[170px] max-w-[min(170px,calc(100vw-8.5rem))] rounded-full px-[13px] py-[7px] text-sm outline-none"
              style={{
                background: "var(--parts-canvas-search)",
                color: "var(--parts-canvas-ink)",
              }}
              data-parts-search-input
            />
          ) : (
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full px-[13px] py-[7px] text-sm"
              style={{
                background: "var(--parts-canvas-search)",
                color: "var(--parts-canvas-muted)",
              }}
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
              className="appearance-none bg-transparent py-[7px] pr-4 text-sm outline-none"
              style={{ color: "var(--parts-canvas-muted)" }}
              aria-label="Sort parts"
              data-parts-sort
            >
              {PARTS_BANK_SORT_OPTIONS.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
            <span
              className="pointer-events-none absolute right-0 top-1/2 -translate-y-1/2 text-xs"
              style={{ color: "var(--parts-canvas-muted)" }}
            >
              ▾
            </span>
          </label>
          <span className="sr-only">{sortLabel}</span>
          {canSelect && !selecting ? (
            <button
              type="button"
              onClick={() => beginSelecting()}
              className="rounded-full px-3 py-1.5 text-sm font-medium"
              style={{
                background: "var(--parts-canvas-tab)",
                color: "var(--parts-canvas-ink)",
                border: "1px solid var(--parts-canvas-tab-border)",
              }}
              data-parts-new-workspace-start
            >
              New workspace
            </button>
          ) : null}
        </div>
        {selecting ? (
          <div className="parts-collection-select" data-parts-select-bar>
            <p
              className="text-sm font-medium"
              style={{ color: "var(--parts-canvas-ink)" }}
              data-parts-select-count
            >
              {selectedCount} selected
            </p>
            <div
              className="parts-collection-history"
              role="group"
              aria-label="History for the new workspace"
            >
              {(["full", "light"] as const).map((mode) => {
                const copy = workspaceHistoryChoice(mode);
                const active = historyMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setHistoryMode(mode)}
                    aria-pressed={active}
                    className="rounded-full px-3 py-1.5 text-sm"
                    style={{
                      background: active
                        ? "var(--parts-canvas-tab)"
                        : "transparent",
                      color: active
                        ? "var(--parts-canvas-ink)"
                        : "var(--parts-canvas-muted)",
                      border: "1px solid var(--parts-canvas-tab-border)",
                    }}
                    data-parts-history={mode}
                  >
                    {copy.label}
                  </button>
                );
              })}
            </div>
            <p
              className="parts-collection-history-helper text-xs"
              style={{ color: "var(--parts-canvas-muted)" }}
              data-parts-history-helper
            >
              {historyCopy.helper}
            </p>
            <div className="parts-collection-select-actions">
              <button
                type="button"
                disabled={creating || selectedCount === 0}
                onClick={() => void createWorkspace()}
                className="rounded-full px-3 py-1.5 text-sm font-medium disabled:opacity-50"
                style={{
                  background: "var(--parts-canvas-ink)",
                  color: "var(--parts-canvas-bar)",
                }}
                data-parts-create-workspace
              >
                {creating ? "Creating…" : "Create workspace"}
              </button>
              <button
                type="button"
                disabled={creating}
                onClick={cancelSelecting}
                className="rounded-full px-3 py-1.5 text-sm"
                style={{ color: "var(--parts-canvas-muted)" }}
                data-parts-select-cancel
              >
                Cancel
              </button>
            </div>
            {createError ? (
              <p
                className="w-full text-sm"
                style={{ color: "var(--parts-canvas-ink)" }}
                data-parts-create-error
                role="alert"
              >
                {createError}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>

      {loading && (
        <p className="mt-8 text-sm" style={{ color: "var(--parts-canvas-muted)" }}>
          Decrypting saved parts…
        </p>
      )}

      {!loading && locked && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-100">
          {error}
        </div>
      )}

      {!loading && error && !locked && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-100">
          {error}
        </div>
      )}

      {!loading && !error && visible.length === 0 && filter === "archived" && (
        <p className="py-10 text-center text-sm" style={{ color: "var(--parts-canvas-muted)" }}>
          No archived parts yet.
        </p>
      )}

      {!loading && !error && visible.length === 0 && filter !== "archived" && (
        <p className="py-10 text-center text-sm" style={{ color: "var(--parts-canvas-muted)" }}>
          No parts match this view.
        </p>
      )}

      {!loading && !error && visible.length > 0 && (
        <PartsNodeGrid
          entries={visible}
          archived={filter === "archived"}
          onChanged={refresh}
          selecting={selecting}
          selectedIds={selectedIds}
          onToggleSelect={toggleSelected}
          onBeginWorkspaceSelect={canSelect ? beginSelecting : undefined}
        />
      )}
    </section>
  );
}
