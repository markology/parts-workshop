"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Archive, Search, Trash2, X } from "lucide-react";
import { toast } from "react-hot-toast";
import { useFlowNodesContext } from "@/features/workspace/state/FlowNodesContext";
import { useUIStore } from "@/features/workspace/state/stores/UI";
import { useWorkingStore } from "@/features/workspace/state/stores/useWorkingStore";
import { useIsMobile } from "@/hooks/useIsMobile";
import {
  deletePartsBankEntry,
  importModeSummary,
  importPartFromBank,
  listPartsBank,
  saveCanvasNodeToBank,
  type DecryptedPartsBankEntry,
  type PartsBankImportMode,
} from "@/lib/partsBank";
import type { PartNode, PartNodeData, WorkshopNode } from "@/features/workspace/types/Nodes";
import { saveCanvasMap } from "@/lib/canvasAdapter/client";
import { useThemeContext } from "@/state/context/ThemeContext";

function partTypeLabel(entry: DecryptedPartsBankEntry): string {
  if (entry.partType === "custom" && entry.customPartType) {
    return entry.customPartType;
  }
  return entry.partType || "custom";
}

function storedSummary(entry: DecryptedPartsBankEntry): string {
  const bits = ["identity"];
  const impressionCount = [
    entry.Emotions,
    entry.Thoughts,
    entry.Sensations,
    entry.Behaviors,
    entry.Others,
  ].reduce<number>(
    (sum, bucket) => sum + (Array.isArray(bucket) ? bucket.length : 0),
    0
  );
  if (impressionCount > 0) bits.push(`${impressionCount} impressions`);
  if ((entry.needs?.length ?? 0) > 0) bits.push("needs");
  if ((entry.fears?.length ?? 0) > 0) bits.push("fears");
  if (entry.scratchpad) bits.push("scratchpad");
  return bits.join(" · ");
}

export default function PartsBankDrawer() {
  const isMobile = useIsMobile();
  const { isDark } = useThemeContext();
  const { createNode, setNodes } = useFlowNodesContext();
  const setSelectedPartId = useUIStore((s) => s.setSelectedPartId);
  const mapId = useWorkingStore((s) => s.mapId);
  const nodes = useWorkingStore((s) => s.nodes);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [entries, setEntries] = useState<DecryptedPartsBankEntry[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const next = await listPartsBank();
      setEntries(next);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not open Parts Bank"
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      void refresh();
    }
  }, [open, refresh]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return entries;
    return entries.filter((entry) => {
      const haystack = `${entry.name} ${entry.label ?? ""} ${partTypeLabel(entry)}`.toLowerCase();
      return haystack.includes(needle);
    });
  }, [entries, query]);

  const persistMap = async (nodesToSave?: WorkshopNode[]) => {
    const state = useWorkingStore.getState();
    if (!state.mapId) return;
    const saved = await saveCanvasMap(state.mapId, {
      title: "",
      nodes: (nodesToSave ?? state.nodes) as never,
      edges: state.edges as never,
      sidebarImpressions: state.sidebarImpressions,
      workspaceBgColor: state.workspaceBgColor,
    });
    if (Array.isArray(saved.nodes)) {
      useWorkingStore.getState().setState({ nodes: saved.nodes as never });
    }
  };

  const handleSaveMapParts = async () => {
    setBusyId("save-map");
    try {
      const partNodes = nodes.filter((node) => node.type === "part");
      let savedCount = 0;
      let nextNodes = [...nodes];
      for (const node of partNodes) {
        const partId = await saveCanvasNodeToBank(node as never);
        if (!partId) continue;
        savedCount += 1;
        nextNodes = nextNodes.map((item) =>
          item.id === node.id
            ? ({
                ...item,
                partId,
                data: { ...item.data, partId },
              } as WorkshopNode)
            : item
        );
      }
      setNodes(nextNodes);
      await persistMap(nextNodes);
      await refresh();
      toast.success(
        savedCount === 0
          ? "Name a part before saving it to the Parts Bank."
          : `Saved ${savedCount} part${savedCount === 1 ? "" : "s"} to the Parts Bank.`
      );
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not save to Parts Bank"
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleImport = async (
    entry: DecryptedPartsBankEntry,
    mode: PartsBankImportMode
  ) => {
    setBusyId(`${entry.partId}-${mode}`);
    try {
      const imported = importPartFromBank(entry, entry.partId, mode);
      const created = createNode("part", imported.name);
      if (!created?.id) {
        throw new Error("Could not place the imported part");
      }
      const importedNode = {
        ...created,
        partId: entry.partId,
        data: {
          ...(created.data as PartNodeData),
          ...imported,
        },
      } as PartNode;
      setNodes((prev) =>
        prev.map((node) => (node.id === created.id ? importedNode : node))
      );
      const storeNodes = useWorkingStore.getState().nodes;
      const nextNodes = storeNodes.some((node) => node.id === created.id)
        ? storeNodes.map((node) =>
            node.id === created.id ? importedNode : node
          )
        : [...storeNodes, importedNode];
      setSelectedPartId(created.id);
      await persistMap(nextNodes);
      toast.success(importModeSummary(mode));
      setOpen(false);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not import part"
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (entry: DecryptedPartsBankEntry) => {
    setBusyId(`delete-${entry.partId}`);
    try {
      await deletePartsBankEntry(entry.partId);
      setEntries((prev) => prev.filter((item) => item.partId !== entry.partId));
      toast.success("Removed from Parts Bank. Parts already on maps stay put.");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not delete bank entry"
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="absolute z-[52] flex items-center gap-2 rounded-full px-3 py-2 text-sm font-medium shadow-sm bg-[var(--theme-component)] text-[var(--theme-button-text)] hover:bg-[var(--theme-component-hover)]"
        style={{
          left: isMobile ? 16 : 16,
          bottom: isMobile ? 16 : 20,
        }}
        aria-label="Open Parts Bank"
      >
        <Archive className="w-4 h-4" />
        Parts Bank
      </button>

      {open && (
        <div className="fixed inset-0 z-[95]">
          <button
            type="button"
            className="absolute inset-0 bg-black/40"
            aria-label="Close Parts Bank"
            onClick={() => setOpen(false)}
          />
          <aside
            className="absolute top-0 right-0 h-full flex flex-col shadow-2xl bg-[var(--theme-modal)] text-[var(--theme-text-primary)]"
            style={{
              width: isMobile ? "100%" : 400,
              maxWidth: "100%",
              animation: "partsBankSlideIn 200ms ease-out",
            }}
          >
            <div className="flex items-start justify-between gap-3 px-4 pt-4 pb-3 border-b border-[var(--theme-border)]">
              <div>
                <h2 className="text-lg font-semibold">Parts Bank</h2>
                <p className="text-xs mt-1 text-[var(--theme-text-secondary)]">
                  Reuse a part on this map. Light import brings identity only.
                  Full import also brings impressions and notes.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-full p-2 hover:bg-[var(--theme-component-hover)]"
                aria-label="Close Parts Bank drawer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-4 py-3 flex flex-col gap-3">
              <label className="relative block">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--theme-text-secondary)]" />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search by name or type"
                  className="w-full rounded-full pl-9 pr-3 py-2 text-sm bg-[var(--theme-component)] text-[var(--theme-text-primary)] outline-none"
                />
              </label>
              <button
                type="button"
                onClick={() => void handleSaveMapParts()}
                disabled={busyId === "save-map" || !mapId}
                className="rounded-full px-3 py-2 text-sm font-medium bg-[var(--theme-component)] hover:bg-[var(--theme-component-hover)] disabled:opacity-60"
              >
                {busyId === "save-map"
                  ? "Saving…"
                  : "Save this map’s named parts"}
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-4 pb-6 flex flex-col gap-3">
              {loading && (
                <p className="text-sm text-[var(--theme-text-secondary)]">
                  Decrypting saved parts…
                </p>
              )}
              {!loading && filtered.length === 0 && (
                <p className="text-sm text-[var(--theme-text-secondary)]">
                  No saved parts yet. Name a part on a map, then save it here.
                </p>
              )}
              {filtered.map((entry) => (
                <article
                  key={entry.partId}
                  className="rounded-2xl border border-[var(--theme-border)] bg-[var(--theme-elevated)] p-3 flex flex-col gap-3"
                >
                  <div className="flex items-center gap-3">
                    {entry.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={entry.image}
                        alt=""
                        className="w-12 h-12 rounded-full object-cover"
                      />
                    ) : (
                      <div
                        className="w-12 h-12 rounded-full flex items-center justify-center text-sm font-semibold"
                        style={{
                          background: isDark ? "#334155" : "#e2e8f0",
                        }}
                      >
                        {(entry.name || "?").slice(0, 1).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <h3 className="font-semibold truncate">{entry.name}</h3>
                      <p className="text-xs text-[var(--theme-text-secondary)] truncate">
                        {partTypeLabel(entry)} ·{" "}
                        {entry.appearanceCount === 1
                          ? "1 map"
                          : `${entry.appearanceCount} maps`}
                      </p>
                      <p className="text-xs text-[var(--theme-text-secondary)] truncate">
                        {storedSummary(entry)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDelete(entry)}
                      disabled={busyId === `delete-${entry.partId}`}
                      className="rounded-full p-2 hover:bg-[var(--theme-component-hover)]"
                      aria-label={`Delete ${entry.name} from Parts Bank`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <p className="text-[11px] leading-snug text-[var(--theme-text-secondary)]">
                    Light import keeps name, type, and image. Full import also
                    brings impressions, needs, fears, insights, and scratchpad.
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => void handleImport(entry, "light")}
                      disabled={busyId === `${entry.partId}-light`}
                      className="rounded-full px-3 py-2 text-sm font-medium bg-[var(--theme-component)] hover:bg-[var(--theme-component-hover)]"
                    >
                      Light import
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleImport(entry, "full")}
                      disabled={busyId === `${entry.partId}-full`}
                      className="rounded-full px-3 py-2 text-sm font-medium bg-[var(--theme-button)] text-[var(--theme-button-text)]"
                    >
                      Full import
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </aside>
        </div>
      )}
    </>
  );
}

if (typeof document !== "undefined") {
  const styleId = "parts-bank-slidein";
  if (!document.getElementById(styleId)) {
    const styleEl = document.createElement("style");
    styleEl.id = styleId;
    styleEl.textContent = `
@keyframes partsBankSlideIn {
  from { transform: translateX(16px); opacity: 0; }
  to { transform: translateX(0); opacity: 1; }
}`;
    document.head.appendChild(styleEl);
  }
}
