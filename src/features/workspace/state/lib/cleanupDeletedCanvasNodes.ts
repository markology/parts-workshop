import type { Edge } from "@xyflow/react";
import type {
  ConnectedNodeType,
  TensionNode,
  WorkshopNode,
} from "@/features/workspace/types/Nodes";

function isRelationshipNode(node: WorkshopNode): node is TensionNode {
  return (
    (node.type === "tension" || node.type === "interaction") &&
    "connectedNodes" in node.data
  );
}

type EditableLike = {
  isContentEditable?: boolean;
  tagName?: string;
  closest?: (selector: string) => unknown;
};

export function isEditableKeyboardTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== "object") return false;
  const element = target as EditableLike;
  if (element.isContentEditable) return true;
  const tag = element.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (typeof element.closest !== "function") return false;
  return Boolean(
    element.closest(
      "input, textarea, select, [contenteditable='true'], [contenteditable=''], .nokey"
    )
  );
}

export function cleanupCanvasAfterNodeRemoval(
  nodes: WorkshopNode[],
  edges: Edge[],
  deletedNodes: WorkshopNode[]
): { nodes: WorkshopNode[]; edges: Edge[] } {
  if (deletedNodes.length === 0) {
    return { nodes, edges };
  }

  const deletedIds = new Set(deletedNodes.map((node) => node.id));
  const deletedPartIds = new Set(
    deletedNodes.filter((node) => node.type === "part").map((node) => node.id)
  );

  const nextNodes = nodes
    .filter((node) => !deletedIds.has(node.id))
    .map((node) => {
      if (!isRelationshipNode(node) || deletedPartIds.size === 0) return node;
      const connectedNodes = node.data.connectedNodes.filter(
        (connectedNode: ConnectedNodeType) =>
          !deletedPartIds.has(connectedNode.part.id)
      );
      if (connectedNodes.length === node.data.connectedNodes.length) {
        return node;
      }
      return {
        ...node,
        data: {
          ...node.data,
          connectedNodes,
        },
      };
    });

  const nextEdges = edges.filter(
    (edge) => !deletedIds.has(edge.source) && !deletedIds.has(edge.target)
  );

  return { nodes: nextNodes, edges: nextEdges };
}
