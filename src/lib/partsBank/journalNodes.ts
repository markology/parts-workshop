import { loadCanvasMap } from "@/lib/canvasAdapter/client";
import type { CanvasNodeLike } from "@/lib/canvasAdapter/types";
import { bankPartIdFromNode } from "./payload";

/**
 * Journal rows are keyed by the canvas node id on a map, not the Parts Bank id.
 * A bank part can appear on several maps, each with its own canvas node id.
 */
export function canvasNodeIdsLinkedToBankPart(
  nodes: CanvasNodeLike[],
  bankPartId: string
): string[] {
  const ids: string[] = [];
  for (const node of nodes) {
    if (node.type !== "part") continue;
    if (bankPartIdFromNode(node) !== bankPartId) continue;
    if (typeof node.id === "string" && node.id.trim()) ids.push(node.id);
  }
  return ids;
}

export async function journalNodeIdsForBankPart(
  bankPartId: string,
  mapIds: string[]
): Promise<string[]> {
  const ids = new Set<string>([bankPartId]);
  for (const mapId of mapIds) {
    try {
      const map = await loadCanvasMap(mapId);
      for (const nodeId of canvasNodeIdsLinkedToBankPart(map.nodes, bankPartId)) {
        ids.add(nodeId);
      }
    } catch {
      // A missing or locked map should not block the rest of the collection.
    }
  }
  return [...ids];
}

export function journalEntryBelongsToBankPart(
  entry: { nodeId?: string | null; partId?: string | null },
  bankPartId: string,
  canvasNodeIds: readonly string[]
): boolean {
  if (entry.partId && entry.partId === bankPartId) return true;
  if (!entry.nodeId) return false;
  return entry.nodeId === bankPartId || canvasNodeIds.includes(entry.nodeId);
}
