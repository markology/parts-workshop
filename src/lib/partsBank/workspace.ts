import { importPartFromBank } from "./import";
import type {
  DecryptedPartsBankEntry,
  PartsBankImportMode,
} from "./types";
import type { CanvasSnapshot } from "@/lib/canvasAdapter/types";

const PART_CARD_WIDTH = 420;
const PART_CARD_GAP = 48;
const PART_CARD_ROW = 560;

export function partNodePosition(index: number): { x: number; y: number } {
  return {
    x: 80 + (index % 3) * (PART_CARD_WIDTH + PART_CARD_GAP),
    y: 80 + Math.floor(index / 3) * PART_CARD_ROW,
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
