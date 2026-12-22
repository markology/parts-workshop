import type { NodeKind } from "@prisma/client";
import type { CanvasNodeLike } from "./types";

const IMPRESSION_TYPES = new Set([
  "emotion",
  "thought",
  "sensation",
  "behavior",
  "other",
  "impression",
  "default",
]);

const RELATIONSHIP_TYPES = new Set([
  "tension",
  "interaction",
  "relationship",
]);

export function nodeKindForCanvasNode(node: CanvasNodeLike): NodeKind {
  const type = String(node.type ?? "");
  if (type === "part") return "PART";
  if (IMPRESSION_TYPES.has(type)) return "IMPRESSION";
  if (RELATIONSHIP_TYPES.has(type)) return "RELATIONSHIP";
  if (node.data?.type === "partData") return "PART";
  if (node.data?.type === "tensionData") return "RELATIONSHIP";
  if (node.data?.type === "impressionData") return "IMPRESSION";
  return "PART";
}

export function isPartNode(node: CanvasNodeLike): boolean {
  return nodeKindForCanvasNode(node) === "PART";
}
