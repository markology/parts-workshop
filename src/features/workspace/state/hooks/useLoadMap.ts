import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  isMapSaveConflicted,
  loadCanvasMap,
  rememberSaveSeq,
} from "@/lib/canvasAdapter/client";
import {
  isWorkingMapDirty,
  rememberLoadedMap,
  waitForMapSave,
} from "../lib/mapSaveCoordinator";
import { notifyMapReload } from "../lib/mapReload";
import { withWorkspacePartNodeStyle } from "@/lib/partsBank/workspace";
import { useWorkingStore } from "../stores/useWorkingStore";
import type { WorkshopNode } from "@/features/workspace/types/Nodes";
import type { JournalEntry } from "@/features/workspace/types/Journal";
import type { Edge } from "@xyflow/react";

const CATCH_UP_MS = [1500, 4000, 8000];

function styleMap(map: Awaited<ReturnType<typeof loadCanvasMap>>) {
  return {
    ...map,
    nodes: (map.nodes as WorkshopNode[]).map((node) =>
      withWorkspacePartNodeStyle(node)
    ),
    edges: map.edges as Edge[],
    journalEntries: (map.journalEntries ?? []) as JournalEntry[],
  };
}

export const useLoadMap = (mapId: string) => {
  const query = useQuery({
    queryKey: ["map", mapId],
    queryFn: async () => {
      await waitForMapSave(mapId);
      const map = await loadCanvasMap(mapId);
      return styleMap(map);
    },
    staleTime: 0, // Always fetch fresh data
    gcTime: 0, // Don't cache data
    enabled: !!mapId, // Only run if mapId exists
  });

  const loadedSeq = query.data?.saveSeq;

  useEffect(() => {
    if (!mapId || typeof loadedSeq !== "number") return;
    let cancelled = false;
    let seenSeq = loadedSeq;

    const timers = CATCH_UP_MS.map((delay) =>
      window.setTimeout(() => {
        void (async () => {
          if (cancelled || isWorkingMapDirty(mapId) || isMapSaveConflicted(mapId)) {
            return;
          }
          const store = useWorkingStore.getState();
          if (!store.hydrated || store.mapId !== mapId) return;
          try {
            const map = styleMap(
              await loadCanvasMap(mapId, { rememberSeq: false })
            );
            if (
              cancelled ||
              isWorkingMapDirty(mapId) ||
              isMapSaveConflicted(mapId)
            ) {
              return;
            }
            if (typeof map.saveSeq !== "number" || map.saveSeq === seenSeq) return;
            const current = useWorkingStore.getState();
            if (!current.hydrated || current.mapId !== mapId) return;
            current.setState({
              nodes: map.nodes,
              edges: map.edges,
            });
            seenSeq = map.saveSeq;
            rememberSaveSeq(mapId, map.saveSeq);
            rememberLoadedMap(mapId);
            notifyMapReload(mapId);
          } catch {
            // The first load already succeeded. A missed catch-up leaves that copy.
          }
        })();
      }, delay)
    );

    return () => {
      cancelled = true;
      for (const timer of timers) window.clearTimeout(timer);
    };
  }, [mapId, loadedSeq]);

  return query;
};
