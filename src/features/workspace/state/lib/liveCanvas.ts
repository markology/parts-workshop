import type { Edge } from "@xyflow/react";
import type { WorkshopNode } from "@/features/workspace/types/Nodes";

type LiveCanvas = {
  mapId: string;
  nodes: WorkshopNode[];
  edges: Edge[];
};

let liveCanvas: LiveCanvas | null = null;

export function publishLiveCanvas(
  mapId: string,
  nodes: WorkshopNode[],
  edges: Edge[]
): void {
  if (!mapId) return;
  liveCanvas = { mapId, nodes, edges };
}

export function readLiveCanvas(mapId: string): LiveCanvas | null {
  if (!mapId || !liveCanvas || liveCanvas.mapId !== mapId) return null;
  return liveCanvas;
}

export function clearLiveCanvas(mapId?: string): void {
  if (!mapId || liveCanvas?.mapId === mapId) {
    liveCanvas = null;
  }
}
