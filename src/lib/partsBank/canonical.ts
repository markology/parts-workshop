import type { CanvasNodeLike, CanvasSnapshot } from "@/lib/canvasAdapter/types";
import { isPartNode } from "@/lib/canvasAdapter/nodeKind";
import {
  bankIdentityKey,
  bankPartIdFromNode,
  extractPartsBankPayload,
  isSavableBankPart,
} from "./payload";
import type { DecryptedPartsBankEntry, PartsBankPayload } from "./types";

function livingProfileRank(payload: PartsBankPayload): number {
  return payload.scratchpad ||
    (payload.needs?.length ?? 0) > 0 ||
    (payload.fears?.length ?? 0) > 0 ||
    (Array.isArray(payload.Emotions) && payload.Emotions.length > 0)
    ? 0
    : 1;
}

export function matchExistingBankId(
  payload: PartsBankPayload,
  existing: DecryptedPartsBankEntry[]
): string | null {
  const key = bankIdentityKey(payload);
  const matches = existing.filter((entry) => bankIdentityKey(entry) === key);
  if (matches.length === 0) return null;
  matches.sort((a, b) => {
    const aEmpty = livingProfileRank(a);
    const bEmpty = livingProfileRank(b);
    if (aEmpty !== bEmpty) return aEmpty - bEmpty;
    return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
  });
  return matches[0]?.partId ?? null;
}

/**
 * Prefer an already-linked bank id. Only fall back to name+type matching
 * for older map parts that have never been linked.
 */
export function resolveCanonicalBankId(
  node: CanvasNodeLike,
  existing: DecryptedPartsBankEntry[]
): string | null {
  const linked = bankPartIdFromNode(node);
  if (linked) return linked;
  if (!isSavableBankPart(node)) return null;
  return matchExistingBankId(extractPartsBankPayload(node), existing);
}

export function stampBankPartIdOnNode(
  node: CanvasNodeLike,
  bankPartId: string | null | undefined
): CanvasNodeLike {
  if (!bankPartId) return node;
  return {
    ...node,
    partId: bankPartId,
    data: {
      ...(node.data ?? {}),
      partId: bankPartId,
    },
  };
}

export function snapshotHasUnlinkedNamedParts(
  snapshot: CanvasSnapshot
): boolean {
  return snapshot.nodes.some(
    (node) =>
      isPartNode(node) && isSavableBankPart(node) && !bankPartIdFromNode(node)
  );
}

export function snapshotBankLinksChanged(
  before: CanvasSnapshot,
  after: CanvasSnapshot
): boolean {
  if (before.nodes.length !== after.nodes.length) return true;
  const beforeById = new Map(before.nodes.map((node) => [node.id, node]));
  for (const node of after.nodes) {
    const previous = beforeById.get(node.id);
    if (!previous) return true;
    if (bankPartIdFromNode(previous) !== bankPartIdFromNode(node)) {
      return true;
    }
  }
  return false;
}
