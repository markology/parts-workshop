import { ImpressionType } from "@/features/workspace/types/Impressions";
import {
  ImpressionNode,
  PartNodeData,
  WorkshopNode,
} from "@/features/workspace/types/Nodes";
import { SidebarImpression } from "@/features/workspace/types/Sidebar";
import { XYPosition } from "@xyflow/react";

export type SidebarImpressionDrag = {
  id: string;
  type: ImpressionType;
  label: string;
};

export function canvasNodeFromSidebarImpression(
  impression: SidebarImpressionDrag,
  position: XYPosition,
  parentPartId: string | null
): ImpressionNode {
  return {
    id: impression.id,
    type: impression.type,
    position,
    hidden: !!parentPartId,
    data: {
      label: impression.label,
      parentNodeId: parentPartId,
    },
    style: {
      backgroundColor: "transparent",
      border: "none",
      borderRadius: 5,
    },
  };
}

export function impressionIdLocations(
  id: string,
  nodes: WorkshopNode[],
  sidebarImpressions: Record<string, Record<string, SidebarImpression>>
): string[] {
  const locations: string[] = [];

  for (const group of Object.values(sidebarImpressions)) {
    if (group?.[id]) locations.push("sidebar");
  }

  for (const node of nodes) {
    if (node.id === id) locations.push("canvas");
    if (node.type !== "part") continue;
    const data = node.data as PartNodeData;
    const buckets = [
      data.Emotions,
      data.Thoughts,
      data.Sensations,
      data.Behaviors,
      data.Others,
      ...Object.values(data.customImpressionBuckets || {}),
    ];
    for (const bucket of buckets) {
      if (Array.isArray(bucket) && bucket.some((impression) => impression.id === id)) {
        locations.push(`part:${node.id}`);
      }
    }
  }

  return locations;
}
