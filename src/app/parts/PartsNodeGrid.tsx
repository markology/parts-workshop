"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ReactFlowProvider } from "@xyflow/react";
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
  restorePartsBankEntry,
  type DecryptedPartsBankEntry,
} from "@/lib/partsBank";
import { toast } from "react-hot-toast";
import "./partsNodes.css";

type Props = {
  entries: DecryptedPartsBankEntry[];
  archived: boolean;
  onChanged: () => Promise<void> | void;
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

function PartsNodeGridInner({ entries, archived, onChanged }: Props) {
  const nodes = useMemo(() => toWorkshopNodes(entries), [entries]);
  const selectedPartId = useUIStore((s) => s.selectedPartId);
  const setSelectedPartId = useUIStore((s) => s.setSelectedPartId);
  const [busyId, setBusyId] = useState<string | null>(null);
  const slotRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const flowKey = entries.map((entry) => entry.partId).join("|");

  useMemo(() => {
    useWorkingStore.getState().setState({
      mapId: "",
      nodes,
      edges: [],
    });
  }, [nodes]);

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
      useUIStore.getState().setSelectedPartId(nodeId);
    });
  }, []);

  useEffect(() => {
    const fitSlots = () => {
      const narrow = window.innerWidth <= 451;
      for (const node of nodes) {
        const slot = slotRefs.current[node.id];
        const scale = slot?.querySelector(".parts-node-scale") as HTMLElement | null;
        if (!slot || !scale) continue;
        if (!narrow) {
          slot.style.height = "";
          continue;
        }
        slot.style.height = "";
      }
    };
    fitSlots();
    window.addEventListener("resize", fitSlots);
    return () => window.removeEventListener("resize", fitSlots);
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

  return (
    <FlowNodesProvider key={flowKey}>
      <div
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
          return (
            <div key={entry.partId} className="parts-node-cell" data-parts-node={entry.partId}>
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
                      <PartNode partId={entry.partId} data={data} />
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
            </div>
          );
        })}
      </div>
      {selectedPartId ? <PartDetailPanel readOnly /> : null}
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
