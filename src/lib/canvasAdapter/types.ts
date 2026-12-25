import type { EncryptedPayload } from "@/lib/crypto/payload";
import type { NodeKind } from "@prisma/client";

/** Placeholder written to legacy plaintext columns after encryption. */
export const ENCRYPTED_PLACEHOLDER = "";

export type CanvasNodeLike = {
  id: string;
  type?: string;
  /** User-level Parts Bank id. Distinct from the React Flow canvas id. */
  partId?: string;
  data?: Record<string, unknown> & {
    label?: string;
    name?: string;
    type?: string;
    partId?: string;
  };
  [key: string]: unknown;
};

export type CanvasEdgeLike = {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
  label?: unknown;
  data?: unknown;
  [key: string]: unknown;
};

export type CanvasSnapshot = {
  title: string;
  notes?: string;
  nodes: CanvasNodeLike[];
  edges: CanvasEdgeLike[];
  sidebarImpressions: unknown;
  workspaceBgColor?: string;
  activeTheme?: string;
};

export type EncryptedNodeRecord = EncryptedPayload & {
  canvasId: string;
  kind: NodeKind;
  partCanvasId?: string | null;
  bankPartId?: string | null;
};

export type EncryptedEdgeRecord = EncryptedPayload & {
  canvasId: string;
  sourceCanvasId: string;
  targetCanvasId: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
};

export type EncryptedPartRecord = EncryptedPayload & {
  canvasId: string;
};

export type EncryptedCanvasWrite = {
  wrappedMapKey: string;
  map: EncryptedPayload;
  nodes: EncryptedNodeRecord[];
  edges: EncryptedEdgeRecord[];
  parts: EncryptedPartRecord[];
  /** Random version token for this save. */
  saveSeq?: number;
  /** Versions this client will replace: last confirmed, plus its own in-flight tokens. */
  expectedSaveSeqs?: number[];
};

export type EncryptedCanvasRead = {
  id: string;
  wrappedMapKey: string | null;
  ciphertext: string | null;
  iv: string | null;
  keyVersion: number | null;
  schemaVersion: number;
  saveSeq: number;
  createdAt: Date | string;
  updatedAt: Date | string;
  isSample: boolean;
  nodes: Array<{
    id: string;
    kind: NodeKind;
    partId: string | null;
    bankPartId?: string | null;
    ciphertext: string;
    iv: string;
    keyVersion: number;
    schemaVersion: number;
  }>;
  edges: Array<{
    id: string;
    sourceNodeId: string;
    targetNodeId: string;
    sourceHandle: string | null;
    targetHandle: string | null;
    ciphertext: string | null;
    iv: string | null;
    keyVersion: number | null;
    schemaVersion: number;
  }>;
  parts: Array<{
    id: string;
    ciphertext: string | null;
    iv: string | null;
    keyVersion: number | null;
    schemaVersion: number;
  }>;
  /** Present only until the owner encrypts a legacy plaintext map. */
  legacyPlaintext?: CanvasSnapshot;
};

export type MapMetadataPayload = {
  v: 1;
  title: string;
  notes?: string;
  sidebarImpressions: unknown;
  workspaceBgColor?: string;
  activeTheme?: string;
};

export type PartPayload = {
  v: 1;
  canvasId: string;
  name: string;
  label?: string;
  partType?: string;
  customPartType?: string;
  age?: number;
  gender?: string;
  scratchpad?: string;
  needs?: string[];
  fears?: string[];
  insights?: string[];
  image?: string;
  Emotions?: unknown;
  Thoughts?: unknown;
  Sensations?: unknown;
  Behaviors?: unknown;
  Others?: unknown;
  customImpressionBuckets?: unknown;
};
