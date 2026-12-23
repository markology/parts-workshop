import { importPartFromBank } from "./import";
import type {
  DecryptedPartsBankEntry,
  PartsBankImportMode,
} from "./types";
import type { CanvasSnapshot } from "@/lib/canvasAdapter/types";

const PART_CARD_ROW = 560;

/** Same wrapper style createNode puts on a workspace part. */
export const WORKSPACE_PART_NODE_STYLE = {
  backgroundColor: "transparent",
  border: "none",
  textAlign: "right" as const,
  zIndex: -1,
  borderRadius: 25,
};

export function partNodePosition(index: number): { x: number; y: number } {
  return {
    x: 80,
    y: 80 + index * PART_CARD_ROW,
  };
}

/**
 * Bank-created workspaces used to omit the React Flow wrapper style.
 * Without it the node renders square and left-aligned. Fill that style in
 * when a saved part node is missing it, and leave any style already set.
 */
export function withWorkspacePartNodeStyle<
  T extends { type?: string; style?: unknown },
>(node: T): T {
  if (node.type !== "part") return node;
  const existing =
    node.style && typeof node.style === "object"
      ? (node.style as Record<string, unknown>)
      : null;
  if (
    existing &&
    existing.textAlign === "right" &&
    existing.borderRadius === 25
  ) {
    return node;
  }
  return {
    ...node,
    style: {
      ...WORKSPACE_PART_NODE_STYLE,
      ...(existing ?? {}),
      textAlign: existing?.textAlign ?? "right",
      borderRadius: existing?.borderRadius ?? 25,
    },
  };
}

export function buildWorkspaceSnapshotFromBankParts(
  entries: DecryptedPartsBankEntry[],
  mode: PartsBankImportMode,
  title = `Session ${new Date().toLocaleDateString()}`
): CanvasSnapshot {
  const nodes = entries.map((entry, index) => {
    const imported = importPartFromBank(entry, entry.partId, mode);
    const canvasId = `bank-${entry.partId}-${index}`;
    return {
      id: canvasId,
      type: "part",
      partId: entry.partId,
      position: partNodePosition(index),
      style: { ...WORKSPACE_PART_NODE_STYLE },
      data: {
        ...imported,
        partId: entry.partId,
      },
    };
  });

  return {
    title,
    nodes,
    edges: [],
    sidebarImpressions: {
      Emotions: {},
      Thoughts: {},
      Sensations: {},
      Behaviors: {},
      Others: {},
    },
  };
}
