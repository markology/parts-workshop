import {
  decryptPayload,
  encryptPayload,
  type EncryptedPayload,
} from "@/lib/crypto/payload";
import { normalizeCanvasSnapshot } from "./legacy";
import { isPartNode, nodeKindForCanvasNode } from "./nodeKind";
import { bankPartIdFromNode } from "@/lib/partsBank/payload";
import type {
  CanvasEdgeLike,
  CanvasNodeLike,
  CanvasSnapshot,
  EncryptedCanvasWrite,
  MapMetadataPayload,
  PartPayload,
} from "./types";

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : {};
}

export function extractMapMetadata(snapshot: CanvasSnapshot): MapMetadataPayload {
  const sidebar = asRecord(snapshot.sidebarImpressions);
  const metadata = asRecord(sidebar._metadata);
  return {
    v: 1,
    title: snapshot.title,
    notes: snapshot.notes,
    sidebarImpressions: snapshot.sidebarImpressions ?? {},
    workspaceBgColor:
      snapshot.workspaceBgColor ??
      (typeof metadata.workspaceBgColor === "string"
        ? metadata.workspaceBgColor
        : undefined),
    activeTheme:
      snapshot.activeTheme ??
      (typeof metadata.activeTheme === "string"
        ? metadata.activeTheme
        : undefined),
  };
}

export function extractPartPayload(node: CanvasNodeLike): PartPayload {
  const data = asRecord(node.data);
  return {
    v: 1,
    canvasId: node.id,
    name: String(data.name ?? data.label ?? ""),
    label: typeof data.label === "string" ? data.label : undefined,
    partType: typeof data.partType === "string" ? data.partType : undefined,
    customPartType:
      typeof data.customPartType === "string" ? data.customPartType : undefined,
    age:
      typeof data.age === "number"
        ? data.age
        : typeof data.age === "string" &&
            data.age.trim() &&
            !Number.isNaN(Number(data.age))
          ? Number(data.age)
          : undefined,
    gender: typeof data.gender === "string" ? data.gender : undefined,
    scratchpad:
      typeof data.scratchpad === "string" ? data.scratchpad : undefined,
    needs: Array.isArray(data.needs) ? (data.needs as string[]) : undefined,
    fears: Array.isArray(data.fears) ? (data.fears as string[]) : undefined,
    insights: Array.isArray(data.insights)
      ? (data.insights as string[])
      : undefined,
    image: typeof data.image === "string" ? data.image : undefined,
    Emotions: data.Emotions,
    Thoughts: data.Thoughts,
    Sensations: data.Sensations,
    Behaviors: data.Behaviors,
    Others: data.Others,
    customImpressionBuckets: data.customImpressionBuckets,
  };
}

export async function encryptCanvasSnapshot(
  snapshot: CanvasSnapshot,
  dek: CryptoKey,
  wrappedMapKey: string
): Promise<EncryptedCanvasWrite> {
  snapshot = normalizeCanvasSnapshot(snapshot);
  const map = await encryptPayload(extractMapMetadata(snapshot), dek);

  const nodes = await Promise.all(
    snapshot.nodes.map(async (node) => {
      const encrypted = await encryptPayload(node, dek);
      return {
        canvasId: node.id,
        kind: nodeKindForCanvasNode(node),
        partCanvasId: isPartNode(node) ? node.id : null,
        bankPartId: isPartNode(node) ? bankPartIdFromNode(node) : null,
        ...encrypted,
      };
    })
  );

  const edges = await Promise.all(
    snapshot.edges.map(async (edge) => {
      const encrypted = await encryptPayload(edge, dek);
      return {
        canvasId: edge.id,
        sourceCanvasId: edge.source,
        targetCanvasId: edge.target,
        sourceHandle: edge.sourceHandle ?? null,
        targetHandle: edge.targetHandle ?? null,
        ...encrypted,
      };
    })
  );

  const parts = await Promise.all(
    snapshot.nodes.filter(isPartNode).map(async (node) => {
      const encrypted = await encryptPayload(extractPartPayload(node), dek);
      return {
        canvasId: node.id,
        ...encrypted,
      };
    })
  );

  return { wrappedMapKey, map, nodes, edges, parts };
}

export async function decryptMapMetadata(
  payload: EncryptedPayload,
  dek: CryptoKey
): Promise<MapMetadataPayload> {
  return decryptPayload<MapMetadataPayload>(payload, dek);
}

export async function decryptCanvasNode(
  payload: EncryptedPayload,
  dek: CryptoKey
): Promise<CanvasNodeLike> {
  return decryptPayload<CanvasNodeLike>(payload, dek);
}

export async function decryptCanvasEdge(
  payload: EncryptedPayload,
  dek: CryptoKey
): Promise<CanvasEdgeLike> {
  return decryptPayload<CanvasEdgeLike>(payload, dek);
}

export async function decryptPartPayload(
  payload: EncryptedPayload,
  dek: CryptoKey
): Promise<PartPayload> {
  return decryptPayload<PartPayload>(payload, dek);
}

export function snapshotFromDecrypted(options: {
  metadata: MapMetadataPayload;
  nodes: CanvasNodeLike[];
  edges: CanvasEdgeLike[];
}): CanvasSnapshot {
  const sidebar = asRecord(options.metadata.sidebarImpressions);
  const existingMeta = asRecord(sidebar._metadata);
  const sidebarImpressions = {
    ...sidebar,
    _metadata: {
      ...existingMeta,
      workspaceBgColor:
        options.metadata.workspaceBgColor ?? existingMeta.workspaceBgColor,
      activeTheme: options.metadata.activeTheme ?? existingMeta.activeTheme,
    },
  };

  return {
    title: options.metadata.title,
    notes: options.metadata.notes,
    nodes: options.nodes,
    edges: options.edges,
    sidebarImpressions,
    workspaceBgColor: options.metadata.workspaceBgColor,
    activeTheme: options.metadata.activeTheme,
  };
}

export function isEncryptedPayload(value: unknown): value is EncryptedPayload {
  if (!value || typeof value !== "object") return false;
  const payload = value as EncryptedPayload;
  return (
    typeof payload.ciphertext === "string" &&
    typeof payload.iv === "string" &&
    typeof payload.keyVersion === "number" &&
    payload.schemaVersion === 1
  );
}
