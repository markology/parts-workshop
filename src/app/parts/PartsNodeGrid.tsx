"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ReactFlowProvider } from "@xyflow/react";
import { Pin } from "lucide-react";
import PartNode from "@/features/workspace/components/Nodes/PartNode/PartNode";
import PartDetailPanel from "@/features/workspace/components/SideBar/PartDetailPanel";
import { FlowNodesProvider } from "@/features/workspace/state/FlowNodesContext";
import { useJournalStore } from "@/features/workspace/state/stores/Journal";
import { useUIStore } from "@/features/workspace/state/stores/UI";
import { useWorkingStore } from "@/features/workspace/state/stores/useWorkingStore";
import type { PartNodeData } from "@/features/workspace/types/Nodes";
import {
  bankEntryToPartNodeData,
  deletePartsBankEntry,
  isActiveBankStatus,
  restorePartsBankEntry,
  type DecryptedPartsBankEntry,
} from "@/lib/partsBank";
import { toast } from "react-hot-toast";
import PartsCollectionSidebar, {
  PartsCollectionTopActions,
} from "./PartsCollectionSidebar";
import "./partsNodes.css";

type Props = {
  entries: DecryptedPartsBankEntry[];
  archived: boolean;
  onChanged: () => Promise<void> | void;
  selecting?: boolean;
  selectedIds?: string[];
  onToggleSelect?: (partId: string) => void;
  onBeginWorkspaceSelect?: (partId?: string) => void;
};

function toWorkshopNodes(entries: DecryptedPartsBankEntry[]) {
  return entries.map((entry) => {
    const data = bankEntryToPartNodeData(entry, entry.partId) as PartNodeData;
    return {
      id: entry.partId,
      type: "part" as const,
      position: { x: 0, y: 0 },
      data,
    };
  });
}

function PartsNodeGridInner({
  entries,
  archived,
  onChanged,
  selecting = false,
  selectedIds = [],
  onToggleSelect,
  onBeginWorkspaceSelect,
}: Props) {
  const router = useRouter();
  const nodes = useMemo(() => toWorkshopNodes(entries), [entries]);
  const selectedPartId = useUIStore((s) => s.selectedPartId);
  const setSelectedPartId = useUIStore((s) => s.setSelectedPartId);
  const [busyId, setBusyId] = useState<string | null>(null);
  const slotRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const gridRef = useRef<HTMLDivElement | null>(null);
  const flowKey = entries.map((entry) => entry.partId).join("|");
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  useMemo(() => {
    useWorkingStore.getState().setState({
      mapId: "",
      nodes,
      edges: [],
    });
  }, [nodes]);

  useEffect(() => {
    if (selecting && selectedPartId) {
      setSelectedPartId(undefined);
    }
  }, [selecting, selectedPartId, setSelectedPartId]);

  useEffect(() => {
    if (
      selectedPartId &&
      !nodes.some((node) => node.id === selectedPartId)
    ) {
      setSelectedPartId(undefined);
    }
  }, [nodes, selectedPartId, setSelectedPartId]);

  useEffect(() => {
    return () => {
      useWorkingStore.getState().setState({
        mapId: "",
        nodes: [],
        edges: [],
      });
      useUIStore.getState().setSelectedPartId(undefined);
      useJournalStore.getState().closeJournal();
    };
  }, []);

  useEffect(() => {
    return useJournalStore.subscribe((state) => {
      if (state.journalTarget?.type !== "node") return;
      const nodeId = state.journalTarget.nodeId;
      useJournalStore.getState().closeJournal();
      if (selecting) return;
      useUIStore.getState().setSelectedPartId(nodeId);
    });
  }, [selecting]);

  useEffect(() => {
    const fitSlots = () => {
      const grid = gridRef.current;
      const cell = grid?.querySelector(".parts-node-cell") as HTMLElement | null;
      if (!grid || !cell || cell.clientWidth === 0) return;
      const scale = cell.clientWidth / 420;
      grid.style.setProperty("--parts-node-scale", String(scale));
      for (const node of nodes) {
        const slot = slotRefs.current[node.id];
        const scaled = slot?.querySelector(".parts-node-scale") as HTMLElement | null;
        if (!slot || !scaled) continue;
        slot.style.height = `${scaled.offsetHeight * scale}px`;
      }
    };
    fitSlots();
    const frame = window.requestAnimationFrame(fitSlots);
    const observer = new ResizeObserver(fitSlots);
    if (gridRef.current) observer.observe(gridRef.current);
    window.addEventListener("resize", fitSlots);
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", fitSlots);
    };
  }, [nodes]);

  const restore = async (partId: string) => {
    setBusyId(partId);
    try {
      await restorePartsBankEntry(partId);
      toast.success("Restored.");
      await onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not restore part");
    } finally {
      setBusyId(null);
    }
  };

  const permanentlyDelete = async (entry: DecryptedPartsBankEntry) => {
    if (
      !confirm(
        `Permanently delete ${entry.name}? Parts already on maps stay put.`
      )
    ) {
      return;
    }
    setBusyId(entry.partId);
    try {
      await deletePartsBankEntry(entry.partId);
      toast.success("Permanently deleted.");
      await onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete part");
    } finally {
      setBusyId(null);
    }
  };

  const startWorkspaceSelect = (partId: string) => {
    setSelectedPartId(undefined);
    if (onBeginWorkspaceSelect) {
      onBeginWorkspaceSelect(partId);
      return;
    }
    router.push("/parts?new=1");
  };

  const selectedEntry = entries.find((entry) => entry.partId === selectedPartId);
  const selectedArchived =
    archived || (selectedEntry ? !isActiveBankStatus(selectedEntry.status) : false);

  return (
    <FlowNodesProvider key={flowKey}>
      <div
        ref={gridRef}
        className="parts-node-grid"
        data-parts-node-grid
        onContextMenu={(event) => {
          event.preventDefault();
        }}
      >
        {entries.map((entry) => {
          const data = bankEntryToPartNodeData(
            entry,
            entry.partId
          ) as PartNodeData;
          const canSelect =
            selecting && !archived && isActiveBankStatus(entry.status);
          const isChosen = selectedSet.has(entry.partId);
          return (
            <div
              key={entry.partId}
              className={`parts-node-cell${selecting ? " is-selecting" : ""}${
                isChosen ? " is-chosen" : ""
              }`}
              data-parts-node={entry.partId}
            >
              {entry.pinned && isActiveBankStatus(entry.status) ? (
                <span className="parts-node-pin" aria-hidden="true" data-parts-pin-mark>
                  <Pin className="h-4 w-4" />
                </span>
              ) : null}
              <div className="parts-node-select-wrap">
                <div
                  className="parts-node-scale-slot"
                  ref={(el) => {
                    slotRefs.current[entry.partId] = el;
                  }}
                >
                  <div className="parts-node-scale">
                    {isChosen ? (
                      <span
                        className="parts-node-select-mark"
                        aria-hidden="true"
                        data-parts-select-mark
                      />
                    ) : null}
                    <div className="parts-node-shadow">
                      {/* Workspace part nodes carry textAlign: right on the React Flow wrapper. */}
                      <div className="parts-node-workspace-align">
                        <PartNode partId={entry.partId} data={data} />
                      </div>
                    </div>
                  </div>
                </div>
                {canSelect ? (
                  <button
                    type="button"
                    className="parts-node-select-hit"
                    aria-pressed={isChosen}
                    aria-label={`${isChosen ? "Deselect" : "Select"} ${entry.name}`}
                    data-parts-select-node={entry.partId}
                    onClick={(event) => {
                      const journal = event.currentTarget.parentElement?.querySelector(
                        ".journal-icon-button"
                      );
                      if (journal) {
                        const rect = journal.getBoundingClientRect();
                        if (
                          event.clientX >= rect.left &&
                          event.clientX <= rect.right &&
                          event.clientY >= rect.top &&
                          event.clientY <= rect.bottom
                        ) {
                          return;
                        }
                      }
                      onToggleSelect?.(entry.partId);
                    }}
                  />
                ) : selecting ? (
                  <span
                    className="parts-node-select-hit is-blocked"
                    aria-hidden="true"
                  />
                ) : null}
              </div>
              {archived && (
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busyId === entry.partId}
                    onClick={() => void restore(entry.partId)}
                    className="rounded-full px-3 py-1.5 text-xs font-medium"
                    style={{
                      border: "1px solid var(--parts-canvas-tab-border)",
                      background: "var(--parts-canvas-tab)",
                      color: "var(--parts-canvas-ink)",
                    }}
                    data-parts-restore={entry.partId}
                  >
                    Restore
                  </button>
                  <button
                    type="button"
                    disabled={busyId === entry.partId}
                    onClick={() => void permanentlyDelete(entry)}
                    className="rounded-full px-3 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-300"
                    style={{
                      border: "1px solid var(--parts-canvas-tab-border)",
                      background: "var(--parts-canvas-tab)",
                    }}
                    data-parts-delete={entry.partId}
                  >
                    Permanently delete
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {selectedPartId && selectedEntry && !selecting ? (
        <PartDetailPanel
          readOnly
          collectionTopActions={
            <PartsCollectionTopActions
              entry={selectedEntry}
              archived={selectedArchived}
              busy={busyId === selectedEntry.partId}
              onChanged={onChanged}
            />
          }
          collectionSidebar={
            <PartsCollectionSidebar
              entry={selectedEntry}
              archived={selectedArchived}
              busy={busyId === selectedEntry.partId}
              onChanged={onChanged}
              onRestore={() => void restore(selectedEntry.partId)}
              onDelete={() => void permanentlyDelete(selectedEntry)}
              onNewWorkspace={() => startWorkspaceSelect(selectedEntry.partId)}
            />
          }
        />
      ) : null}
    </FlowNodesProvider>
  );
}

export default function PartsNodeGrid(props: Props) {
  return (
    <ReactFlowProvider>
      <PartsNodeGridInner {...props} />
    </ReactFlowProvider>
  );
}
