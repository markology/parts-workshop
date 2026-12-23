import { importPartFromBank } from "./import";
import type {
  DecryptedPartsBankEntry,
  PartsBankImportMode,
} from "./types";
import type { CanvasSnapshot } from "@/lib/canvasAdapter/types";

const PART_CARD_ROW = 560;
const PART_CARD_COL = 500;

/** Same wrapper style createNode puts on a workspace part. */
export const WORKSPACE_PART_NODE_STYLE = {
  backgroundColor: "transparent",
  border: "none",
  textAlign: "right" as const,
  zIndex: -1,
  borderRadius: 25,
};

/** Two columns for a handful of parts, three once a taller stack would not fit. */
export function partGridColumns(count: number): number {
  if (count <= 1) return 1;
  if (count <= 4) return 2;
  return 3;
}

export function partNodePosition(
  index: number,
  count = 1
): { x: number; y: number } {
  const columns = partGridColumns(count);
  const column = index % columns;
  const row = Math.floor(index / columns);
  return {
    x: 80 + column * PART_CARD_COL,
    y: 80 + row * PART_CARD_ROW,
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
      position: partNodePosition(index, entries.length),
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
