import { useQuery } from "@tanstack/react-query";
import { loadCanvasMap } from "@/lib/canvasAdapter/client";
import { waitForMapSave } from "../lib/mapSaveCoordinator";
import { withWorkspacePartNodeStyle } from "@/lib/partsBank/workspace";
import type { WorkshopNode } from "@/features/workspace/types/Nodes";
import type { JournalEntry } from "@/features/workspace/types/Journal";
import type { Edge } from "@xyflow/react";

export const useLoadMap = (mapId: string) => {
  return useQuery({
    queryKey: ["map", mapId],
    queryFn: async () => {
      await waitForMapSave(mapId);
      const map = await loadCanvasMap(mapId);
      return {
        ...map,
        nodes: (map.nodes as WorkshopNode[]).map((node) =>
          withWorkspacePartNodeStyle(node)
        ),
        edges: map.edges as Edge[],
        journalEntries: (map.journalEntries ?? []) as JournalEntry[],
      };
    },
    staleTime: 0, // Always fetch fresh data
    gcTime: 0, // Don't cache data
    enabled: !!mapId, // Only run if mapId exists
  });
};
