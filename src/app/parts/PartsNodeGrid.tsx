"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ReactFlowProvider } from "@xyflow/react";
import { Pin } from "lucide-react";
import PartNode from "@/features/workspace/components/Nodes/PartNode/PartNode";
import PartDetailPanel from "@/features/workspace/components/SideBar/PartDetailPanel";
import JournalDrawer from "@/features/workspace/components/Journal/JournalDrawer";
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
import { journalNodeIdsForBankPart } from "@/lib/partsBank/journalNodes";
import { toast } from "react-hot-toast";
import PartsCollectionSidebar from "./PartsCollectionSidebar";
import "./partsNodes.css";

type Props = {
  entries: DecryptedPartsBankEntry[];
  archived: boolean;
  onChanged: () => Promise<void> | void;
  /** Dashboard pinned list: no journal, no details, click opens the collection. */
  pinnedList?: boolean;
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
  pinnedList = false,
}: Props) {
  const nodes = useMemo(() => toWorkshopNodes(entries), [entries]);
  const selectedPartId = useUIStore((s) => s.selectedPartId);
  const setSelectedPartId = useUIStore((s) => s.setSelectedPartId);
  const journalTarget = useJournalStore((s) => s.journalTarget);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [journalIdsByPart, setJournalIdsByPart] = useState<
    Record<string, string[]>
  >({});
  const slotRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const gridRef = useRef<HTMLDivElement | null>(null);
  const flowKey = entries.map((entry) => entry.partId).join("|");

  useMemo(() => {
    useWorkingStore.getState().setState({
      mapId: "",
      nodes,
      edges: [],
    });
  }, [nodes]);

  useEffect(() => {
    if (pinnedList) return;
    if (
      selectedPartId &&
      !nodes.some((node) => node.id === selectedPartId)
    ) {
      setSelectedPartId(undefined);
    }
  }, [nodes, selectedPartId, setSelectedPartId, pinnedList]);

  useEffect(() => {
    return () => {
      useWorkingStore.getState().setState({
        mapId: "",
        nodes: [],
        edges: [],
      });
      useJournalStore.getState().closeJournal();
    };
  }, []);

  useEffect(() => {
    if (pinnedList) return;
    let cancelled = false;
    void (async () => {
      const next: Record<string, string[]> = {};
      await Promise.all(
        entries.map(async (entry) => {
          next[entry.partId] = await journalNodeIdsForBankPart(
            entry.partId,
            entry.mapIds
          );
        })
      );
      if (!cancelled) setJournalIdsByPart(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [entries, pinnedList]);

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

  const selectedEntry = entries.find((entry) => entry.partId === selectedPartId);
  const openJournalPartId =
    journalTarget?.type === "node" ? journalTarget.nodeId : undefined;
  const matchNodeIds =
    openJournalPartId && openJournalPartId in journalIdsByPart
      ? journalIdsByPart[openJournalPartId]
      : undefined;

  return (
    <FlowNodesProvider key={flowKey}>
      <div
        ref={gridRef}
        className={`parts-node-grid${pinnedList ? " parts-node-grid--pinned" : ""}`}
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
          const card = (
            <>
              {entry.pinned && isActiveBankStatus(entry.status) ? (
                <span className="parts-node-pin" aria-hidden="true" data-parts-pin-mark>
                  <Pin className="h-4 w-4" />
                </span>
              ) : null}
              <div
                className="parts-node-scale-slot"
                ref={(el) => {
                  slotRefs.current[entry.partId] = el;
                }}
              >
                <div className="parts-node-scale">
                  <div className="parts-node-shadow">
                    {/* Workspace part nodes carry textAlign: right on the React Flow wrapper. */}
                    <div className="parts-node-workspace-align">
                      <PartNode
                        partId={entry.partId}
                        data={data}
                        hideJournal={pinnedList}
                      />
                    </div>
                  </div>
                </div>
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
            </>
          );
          return (
            <div key={entry.partId} className="parts-node-cell" data-parts-node={entry.partId}>
              {pinnedList ? (
                <Link
                  href={`/parts?part=${encodeURIComponent(entry.partId)}`}
                  className="parts-pinned-card"
                  data-pinned-part={entry.partId}
                  aria-label={`Open ${entry.name || entry.label || "part"} in Parts Collection`}
                  onClick={() => {
                    useUIStore.getState().setSelectedPartId(undefined);
                  }}
                >
                  {card}
                </Link>
              ) : (
                card
              )}
            </div>
          );
        })}
      </div>
      {!pinnedList && selectedPartId && selectedEntry ? (
        <PartDetailPanel
          readOnly
          collectionJournalNodeIds={journalIdsByPart[selectedEntry.partId]}
          collectionSidebar={
            <PartsCollectionSidebar
              entry={selectedEntry}
              archived={archived || !isActiveBankStatus(selectedEntry.status)}
              busy={busyId === selectedEntry.partId}
              onChanged={onChanged}
              onRestore={() => void restore(selectedEntry.partId)}
              onDelete={() => void permanentlyDelete(selectedEntry)}
            />
          }
        />
      ) : null}
      {!pinnedList ? (
        <JournalDrawer readOnly matchNodeIds={matchNodeIds} />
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
