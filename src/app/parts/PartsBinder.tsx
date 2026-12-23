"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import {
  filterAndSortPartsBank,
  isActiveBankStatus,
  listPartsBank,
  PARTS_BANK_SORT_OPTIONS,
  PartsBankVaultLockedError,
  type DecryptedPartsBankEntry,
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
  const [entries, setEntries] = useState<DecryptedPartsBankEntry[]>([]);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<PartsBankSort>("recent");
  const [filter, setFilter] = useState<RoleFilter>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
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
      if (variant === "overlay") onClose?.();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose, query, searchOpen, variant]);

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

  return (
    <section data-parts-binder>
      <div className="mb-6 flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
          <div className="min-w-[9.5rem] shrink-0">
            {variant === "overlay" ? (
              <button
                type="button"
                onClick={onClose}
                className="hover:opacity-80"
                style={{
                  fontSize: 11.5,
                  fontWeight: 600,
                  letterSpacing: "0.08em",
                  color: "var(--parts-canvas-muted)",
                }}
                aria-label="Close Parts Binder"
                data-parts-binder-close
              >
                ← WORKSPACES
              </button>
            ) : (
              <Link
                href="/dashboard"
                className="hover:opacity-80"
                style={{
                  fontSize: 11.5,
                  fontWeight: 600,
                  letterSpacing: "0.08em",
                  color: "var(--parts-canvas-muted)",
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
                color: "var(--parts-canvas-ink)",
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
                className="w-[170px] max-w-[min(170px,calc(100vw-8.5rem))] rounded-full px-[13px] py-[7px] text-sm outline-none"
                style={{
                  border: "1px solid var(--parts-canvas-search-border)",
                  background: "var(--parts-canvas-search-input-bg, var(--parts-canvas-search-bg))",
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
                  border: "1px solid var(--parts-canvas-search-border)",
                  background: "var(--parts-canvas-search-bg)",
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
                  onClick={() => setFilter(item.id)}
                  aria-pressed={active}
                  className="rounded-full px-3 py-1.5 text-sm"
                  style={{
                    background: active ? "var(--parts-canvas-tab)" : "transparent",
                    border: active
                      ? "1px solid var(--parts-canvas-tab-border)"
                      : "1px solid transparent",
                    boxShadow: active ? "0 2px 6px rgba(0,0,0,0.06)" : "none",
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
        </div>
      </div>

      {loading && (
        <p className="text-sm" style={{ color: "var(--parts-canvas-muted)" }}>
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
        />
      )}
    </section>
  );
}
