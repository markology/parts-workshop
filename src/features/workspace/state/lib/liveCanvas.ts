import type { Edge } from "@xyflow/react";
import type { WorkshopNode } from "@/features/workspace/types/Nodes";

type LiveCanvas = {
  mapId: string;
  nodes: WorkshopNode[];
  edges: Edge[];
};

let liveCanvas: LiveCanvas | null = null;
const listeners = new Set<(mapId: string) => void>();

export function subscribeLiveCanvas(
  listener: (mapId: string) => void
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function publishLiveCanvas(
  mapId: string,
  nodes: WorkshopNode[],
  edges: Edge[]
): void {
  if (!mapId) return;
  liveCanvas = { mapId, nodes, edges };
  for (const listener of listeners) listener(mapId);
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
