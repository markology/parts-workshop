"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "react-hot-toast";
import {
  createWorkspaceFromBankParts,
  isActiveBankStatus,
  listPartsBank,
  type DecryptedPartsBankEntry,
  type PartsBankImportMode,
} from "@/lib/partsBank";

type Props = {
  open: boolean;
  onClose: () => void;
  onFresh: () => Promise<void> | void;
};

function partTypeLabel(entry: DecryptedPartsBankEntry): string {
  if (entry.partType === "custom" && entry.customPartType) {
    return entry.customPartType;
  }
  return entry.partType || "custom";
}

export default function DashboardStartWorkspace({
  open,
  onClose,
  onFresh,
}: Props) {
  const router = useRouter();
  const [mode, setMode] = useState<"choose" | "bank">("choose");
  const [importMode, setImportMode] = useState<PartsBankImportMode>("light");
  const [entries, setEntries] = useState<DecryptedPartsBankEntry[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) {
      setMode("choose");
      setSelected([]);
      return;
    }
  }, [open]);

  useEffect(() => {
    if (!open || mode !== "bank") return;
    setLoading(true);
    void listPartsBank()
      .then((next) =>
        setEntries(next.filter((entry) => isActiveBankStatus(entry.status)))
      )
      .catch((error) => {
        toast.error(
          error instanceof Error ? error.message : "Could not load Parts Binder"
        );
      })
      .finally(() => setLoading(false));
  }, [open, mode]);

  const selectedCount = selected.length;
  const canLaunch = selectedCount > 0 && !busy;

  const toggle = (partId: string) => {
    setSelected((prev) =>
      prev.includes(partId)
        ? prev.filter((id) => id !== partId)
        : [...prev, partId]
    );
  };

  const launch = async () => {
    setBusy(true);
    try {
      const created = await createWorkspaceFromBankParts(selected, importMode);
      router.push(`/workspace/${created.id}`);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not start workspace"
      );
      setBusy(false);
    }
  };

  const activeEntries = useMemo(() => entries, [entries]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[92] flex items-end sm:items-center justify-center p-0 sm:p-6">
      <button
        type="button"
        className="absolute inset-0 bg-black/40"
        aria-label="Close start workspace"
        onClick={onClose}
      />
      <div
        className="relative w-full sm:max-w-lg max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white dark:bg-slate-950 p-5 shadow-2xl"
        data-start-workspace-chooser
      >
        {mode === "choose" ? (
          <div className="space-y-4">
            <h2 className="text-xl font-semibold text-slate-900 dark:text-white">
              New Workspace
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Start with parts you already know, or begin with a blank workspace.
            </p>
            <button
              type="button"
              onClick={() => setMode("bank")}
              className="w-full rounded-2xl border border-slate-200 dark:border-slate-800 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-900"
              data-start-from-parts-bank
            >
              <p className="font-semibold text-slate-900 dark:text-white">
                Start with existing parts
              </p>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Pick one or more parts and place them on a new workspace.
              </p>
            </button>
            <button
              type="button"
              onClick={() => void onFresh()}
              className="w-full rounded-2xl border border-slate-200 dark:border-slate-800 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-900"
            >
              <p className="font-semibold text-slate-900 dark:text-white">
                Start blank workspace
              </p>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Open an empty workspace and add parts as you go.
              </p>
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-xl font-semibold text-slate-900 dark:text-white">
                Start with existing parts
              </h2>
              <button
                type="button"
                onClick={() => setMode("choose")}
                className="text-sm text-slate-500 dark:text-slate-400"
              >
                Back
              </button>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setImportMode("light")}
                aria-pressed={importMode === "light"}
                className={`rounded-full px-3 py-1.5 text-xs font-medium ${
                  importMode === "light"
                    ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900"
                    : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200"
                }`}
              >
                Without history
              </button>
              <button
                type="button"
                onClick={() => setImportMode("full")}
                aria-pressed={importMode === "full"}
                className={`rounded-full px-3 py-1.5 text-xs font-medium ${
                  importMode === "full"
                    ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900"
                    : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200"
                }`}
              >
                With history
              </button>
            </div>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {importMode === "full"
                ? "Brings their impressions, needs, fears, insights and scratchpad."
                : "Brings the name, type, image, age and gender. Everything else starts empty."}
            </p>
            {loading && (
              <p className="text-sm text-slate-500 dark:text-slate-400">Decrypting saved parts…</p>
            )}
            {!loading && activeEntries.length === 0 && (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No active parts yet. Name a part on a map first.
              </p>
            )}
            <div className="space-y-2">
              {activeEntries.map((entry) => {
                const image = entry.image || entry.imageUrl;
                return (
                <label
                  key={entry.partId}
                  className="flex items-center gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 px-3 py-2"
                >
                  <input
                    type="checkbox"
                    checked={selected.includes(entry.partId)}
                    onChange={() => toggle(entry.partId)}
                  />
                  {image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={image}
                      alt=""
                      className="h-10 w-10 shrink-0 rounded-xl object-cover"
                    />
                  ) : null}
                  <span className="min-w-0">
                    <span className="block font-medium text-slate-900 dark:text-white truncate">
                      {entry.name}
                    </span>
                    <span className="block text-xs text-slate-500 dark:text-slate-400">
                      {partTypeLabel(entry)}
                    </span>
                  </span>
                </label>
                );
              })}
            </div>
            <button
              type="button"
              disabled={!canLaunch}
              onClick={() => void launch()}
              className="w-full rounded-full px-4 py-2 text-sm font-semibold text-white bg-slate-900 disabled:opacity-50 dark:bg-white dark:text-slate-900"
            >
              {busy
                ? "Starting…"
                : `Create Workspace (${selectedCount}) →`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
