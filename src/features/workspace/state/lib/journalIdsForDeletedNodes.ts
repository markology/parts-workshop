import {
  PartNodeData,
  WorkshopNode,
} from "@/features/workspace/types/Nodes";

export function nestedImpressionIds(node: WorkshopNode | undefined): string[] {
  if (!node || node.type !== "part") return [];
  const data = node.data as PartNodeData;
  const buckets = [
    data.Emotions,
    data.Thoughts,
    data.Sensations,
    data.Behaviors,
    data.Others,
    ...Object.values(data.customImpressionBuckets || {}),
  ];
  return buckets.flatMap((bucket) =>
    Array.isArray(bucket) ? bucket.map((impression) => impression.id) : []
  );
}

export function journalIdsForDeletedNodes(
  deletedNodes: WorkshopNode[]
): string[] {
  const ids = deletedNodes.flatMap((node) => [
    node.id,
    ...nestedImpressionIds(node),
  ]);
  return [...new Set(ids)];
}
