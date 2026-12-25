/**
 * Browser Canvas Adapter.
 * Encrypts all user content with the per-map DEK before it leaves the device.
 * Never writes maps/parts/nodes/edges/impressions to localStorage.
 */

import {
  generateMapDek,
  getMapDek,
  getMasterKey,
  setMapDek,
  unwrapMapDek,
  wrapMapDek,
} from "@/lib/crypto";
import { ensureVaultUnlocked } from "@/lib/crypto/unlockVault";
import {
  decryptCanvasEdge,
  decryptCanvasNode,
  decryptMapMetadata,
  encryptCanvasSnapshot,
  snapshotFromDecrypted,
} from "./payloads";
import { normalizeCanvasSnapshot } from "./legacy";
import type {
  CanvasSnapshot,
  EncryptedCanvasRead,
  EncryptedCanvasWrite,
} from "./types";
import { syncSnapshotPartsToBank } from "@/lib/partsBank/client";
import {
  clearJournalAdapterMemory,
  decryptJournalRecords,
} from "@/lib/journal/client";
import {
  snapshotBankLinksChanged,
  snapshotHasUnlinkedNamedParts,
  stampBankPartIdOnNode,
} from "@/lib/partsBank/canonical";

export class VaultLockedError extends Error {
  constructor() {
    super("Vault is locked");
    this.name = "VaultLockedError";
  }
}

const titleByMapId = new Map<string, string>();
const wrappedMapKeyByMapId = new Map<string, string>();
const saveSeqByMapId = new Map<string, number>();

/** Browsers reject a keepalive body larger than about 64 KiB. */
export const KEEPALIVE_BODY_LIMIT = 64 * 1024;

export class StaleMapSaveError extends Error {
  readonly reason: "superseded" | "elsewhere";

  constructor(reason: "superseded" | "elsewhere" = "superseded") {
    super("A newer map save already landed");
    this.name = "StaleMapSaveError";
    this.reason = reason;
  }
}

export function recalledSaveSeq(mapId: string): number {
  return saveSeqByMapId.get(mapId) ?? 0;
}

export function rememberSaveSeq(mapId: string, saveSeq: number | null | undefined): void {
  if (!mapId || typeof saveSeq !== "number" || !Number.isFinite(saveSeq)) return;
  const current = saveSeqByMapId.get(mapId) ?? 0;
  if (saveSeq > current) saveSeqByMapId.set(mapId, saveSeq);
}

export function claimSaveSeq(mapId: string): number {
  const next = (saveSeqByMapId.get(mapId) ?? 0) + 1;
  saveSeqByMapId.set(mapId, next);
  return next;
}

const highestSentSeqByMapId = new Map<string, number>();
const conflictedMapIds = new Set<string>();

export function isMapSaveConflicted(mapId: string): boolean {
  return conflictedMapIds.has(mapId);
}

export function clearMapSaveConflict(mapId: string): void {
  conflictedMapIds.delete(mapId);
}

export function markMapSaveConflict(mapId: string): void {
  if (mapId) conflictedMapIds.add(mapId);
}

export function noteSaveSeqSent(mapId: string, saveSeq: number): void {
  const current = highestSentSeqByMapId.get(mapId) ?? 0;
  if (saveSeq > current) highestSentSeqByMapId.set(mapId, saveSeq);
}

export function staleSaveReason(
  mapId: string,
  saveSeq: number
): "superseded" | "elsewhere" {
  const highestSent = highestSentSeqByMapId.get(mapId) ?? 0;
  return saveSeq < highestSent ? "superseded" : "elsewhere";
}

export function keepaliveFits(bytes: number): boolean {
  return bytes > 0 && bytes <= KEEPALIVE_BODY_LIMIT;
}

export function rememberMapTitle(mapId: string, title: string): void {
  if (title) titleByMapId.set(mapId, title);
}

export function recalledMapTitle(mapId: string): string {
  return titleByMapId.get(mapId) ?? "";
}

export function rememberWrappedMapKey(
  mapId: string,
  wrappedMapKey: string | null | undefined
): void {
  if (wrappedMapKey) wrappedMapKeyByMapId.set(mapId, wrappedMapKey);
}

export function recalledWrappedMapKey(mapId: string): string | null {
  return wrappedMapKeyByMapId.get(mapId) ?? null;
}

export function forgetCanvasMapMemory(mapId: string): void {
  titleByMapId.delete(mapId);
  wrappedMapKeyByMapId.delete(mapId);
  saveSeqByMapId.delete(mapId);
  highestSentSeqByMapId.delete(mapId);
  conflictedMapIds.delete(mapId);
}

/** Drop in-memory titles and wrapped map keys after vault lock / reset. */
export function clearCanvasAdapterMemory(): void {
  titleByMapId.clear();
  wrappedMapKeyByMapId.clear();
  saveSeqByMapId.clear();
  highestSentSeqByMapId.clear();
  conflictedMapIds.clear();
  clearJournalAdapterMemory();
}

async function requireMasterKey(): Promise<CryptoKey> {
  const held = getMasterKey();
  if (held) return held;

  const state = await ensureVaultUnlocked();
  if (state.status !== "unlocked") {
    clearCanvasAdapterMemory();
    throw new VaultLockedError();
  }
  const masterKey = getMasterKey();
  if (!masterKey) {
    clearCanvasAdapterMemory();
    throw new VaultLockedError();
  }
  return masterKey;
}

async function ensureMapDek(
  mapId: string,
  wrappedMapKey: string | null
): Promise<{ dek: CryptoKey; wrappedMapKey: string }> {
  const held = getMapDek(mapId);
  const masterKey = await requireMasterKey();

  if (held && wrappedMapKey) {
    rememberWrappedMapKey(mapId, wrappedMapKey);
    return { dek: held, wrappedMapKey };
  }

  if (wrappedMapKey) {
    const dek = await unwrapMapDek(wrappedMapKey, masterKey, true);
    setMapDek(mapId, dek);
    rememberWrappedMapKey(mapId, wrappedMapKey);
    return { dek, wrappedMapKey };
  }

  const dek = await generateMapDek(true);
  const wrapped = await wrapMapDek(dek, masterKey);
  setMapDek(mapId, dek);
  rememberWrappedMapKey(mapId, wrapped);
  return { dek, wrappedMapKey: wrapped };
}

export async function decryptEncryptedCanvas(
  record: EncryptedCanvasRead
): Promise<CanvasSnapshot> {
  if (record.legacyPlaintext && !record.ciphertext) {
    return record.legacyPlaintext;
  }

  if (!record.wrappedMapKey || !record.ciphertext || !record.iv) {
    return {
      title: "",
      nodes: [],
      edges: [],
      sidebarImpressions: {},
    };
  }

  const { dek } = await ensureMapDek(record.id, record.wrappedMapKey);
  const metadata = await decryptMapMetadata(
    {
      ciphertext: record.ciphertext,
      iv: record.iv,
      keyVersion: record.keyVersion ?? 1,
      schemaVersion: 1,
    },
    dek
  );

  const nodes = await Promise.all(
    record.nodes.map(async (node) => {
      const decrypted = await decryptCanvasNode(
        {
          ciphertext: node.ciphertext,
          iv: node.iv,
          keyVersion: node.keyVersion,
          schemaVersion: 1,
        },
        dek
      );
      return stampBankPartIdOnNode(decrypted, node.bankPartId);
    })
  );

  const edges = await Promise.all(
    record.edges
      .filter((edge) => edge.ciphertext && edge.iv)
      .map((edge) =>
        decryptCanvasEdge(
          {
            ciphertext: edge.ciphertext as string,
            iv: edge.iv as string,
            keyVersion: edge.keyVersion ?? 1,
            schemaVersion: 1,
          },
          dek
        )
      )
  );

  return snapshotFromDecrypted({ metadata, nodes, edges });
}

export async function encryptSnapshotForMap(
  mapId: string,
  snapshot: CanvasSnapshot,
  existingWrappedMapKey: string | null
): Promise<EncryptedCanvasWrite> {
  const { dek, wrappedMapKey } = await ensureMapDek(
    mapId,
    existingWrappedMapKey
  );
  return encryptCanvasSnapshot(snapshot, dek, wrappedMapKey);
}

async function fetchEncryptedMap(mapId: string): Promise<EncryptedCanvasRead> {
  const res = await fetch(`/api/maps/${mapId}`);
  if (!res.ok) {
    const errorText = await res.text();
    throw new Error(
      `Failed to load map: ${res.status} ${res.statusText} - ${errorText}`
    );
  }
  return (await res.json()) as EncryptedCanvasRead;
}

export async function loadCanvasMap(
  mapId: string,
  options?: { rememberSeq?: boolean }
): Promise<
  CanvasSnapshot & {
    id: string;
    saveSeq: number;
    journalEntries?: unknown[];
    createdAt?: string;
    updatedAt?: string;
  }
> {
  await requireMasterKey();
  const encrypted = await fetchEncryptedMap(mapId);
  if (options?.rememberSeq !== false) {
    rememberSaveSeq(encrypted.id, encrypted.saveSeq);
    clearMapSaveConflict(encrypted.id);
  }
  let snapshot = await decryptEncryptedCanvas(encrypted);

  if (encrypted.legacyPlaintext && !encrypted.ciphertext) {
    snapshot = normalizeCanvasSnapshot(encrypted.legacyPlaintext);
    await saveCanvasMap(mapId, snapshot, null);
  } else if (snapshotHasUnlinkedNamedParts(snapshot)) {
    try {
      const linked = await syncSnapshotPartsToBank(snapshot);
      if (snapshotBankLinksChanged(snapshot, linked)) {
        const saved = await saveCanvasMap(
          mapId,
          linked,
          encrypted.wrappedMapKey
        );
        snapshot = saved;
      } else {
        snapshot = linked;
      }
    } catch {
      // Keep the decrypted map usable if bank linking is unavailable.
    }
  }

  rememberMapTitle(encrypted.id, snapshot.title);
  rememberWrappedMapKey(encrypted.id, encrypted.wrappedMapKey);

  return {
    id: encrypted.id,
    saveSeq: encrypted.saveSeq,
    ...snapshot,
    journalEntries: await decryptJournalRecords(
      ((encrypted as EncryptedCanvasRead & { journalEntries?: unknown[] })
        .journalEntries ?? []) as unknown[]
    ),
    createdAt:
      typeof encrypted.createdAt === "string"
        ? encrypted.createdAt
        : encrypted.createdAt?.toString(),
    updatedAt:
      typeof encrypted.updatedAt === "string"
        ? encrypted.updatedAt
        : encrypted.updatedAt?.toString(),
  };
}

export async function saveCanvasMap(
  mapId: string,
  snapshot: CanvasSnapshot,
  existingWrappedMapKey?: string | null,
  saveSeq?: number
): Promise<CanvasSnapshot & { id: string }> {
  if (isMapSaveConflicted(mapId)) {
    throw new StaleMapSaveError("elsewhere");
  }
  const seq = saveSeq ?? claimSaveSeq(mapId);
  await requireMasterKey();

  let wrapped =
    existingWrappedMapKey !== undefined
      ? existingWrappedMapKey
      : recalledWrappedMapKey(mapId);
  if (!wrapped && existingWrappedMapKey === undefined) {
    try {
      const current = await fetchEncryptedMap(mapId);
      wrapped = current.wrappedMapKey;
      rememberWrappedMapKey(mapId, current.wrappedMapKey);
    } catch {
      wrapped = null;
    }
  }

  const snapshotWithTitle: CanvasSnapshot = {
    ...snapshot,
    title: snapshot.title || recalledMapTitle(mapId),
  };
  rememberMapTitle(mapId, snapshotWithTitle.title);

  let snapshotToSave = snapshotWithTitle;
  try {
    snapshotToSave = await syncSnapshotPartsToBank(snapshotWithTitle);
  } catch {
    snapshotToSave = snapshotWithTitle;
  }

  const encrypted = await encryptSnapshotForMap(
    mapId,
    snapshotToSave,
    wrapped
  );
  rememberWrappedMapKey(mapId, encrypted.wrappedMapKey);
  await putEncryptedMap(mapId, encrypted, { keepalive: false, saveSeq: seq });

  return { id: mapId, ...snapshotToSave };
}

async function putEncryptedMap(
  mapId: string,
  encrypted: EncryptedCanvasWrite,
  options: { keepalive: boolean; saveSeq: number }
): Promise<void> {
  const saveSeq = options.saveSeq;
  const body = JSON.stringify({ ...encrypted, saveSeq });
  const bytes = new TextEncoder().encode(body).length;
  const keepalive = options.keepalive && keepaliveFits(bytes);
  noteSaveSeqSent(mapId, saveSeq);
  const res = await fetch(`/api/maps/${mapId}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body,
    keepalive,
  });
  if (res.status === 409) {
    const reason = staleSaveReason(mapId, saveSeq);
    if (reason === "elsewhere") conflictedMapIds.add(mapId);
    throw new StaleMapSaveError(reason);
  }
  if (!res.ok) {
    throw new Error("Failed to save map");
  }
}

/**
 * Encrypt the current map for an exit save.
 * Skips Parts Bank network calls so the PUT can start before the page dies.
 * The returned body is ciphertext only.
 */
export async function encryptMapForExit(
  mapId: string,
  snapshot: CanvasSnapshot
): Promise<{ body: string; bytes: number; keepalive: boolean }> {
  await requireMasterKey();
  const wrapped = recalledWrappedMapKey(mapId);
  const snapshotWithTitle: CanvasSnapshot = {
    ...snapshot,
    title: snapshot.title || recalledMapTitle(mapId),
  };
  const encrypted = await encryptSnapshotForMap(
    mapId,
    snapshotWithTitle,
    wrapped
  );
  rememberWrappedMapKey(mapId, encrypted.wrappedMapKey);
  const body = JSON.stringify(encrypted);
  const bytes = new TextEncoder().encode(body).length;
  return { body, bytes, keepalive: keepaliveFits(bytes) };
}

export async function sendEncryptedMapBody(
  mapId: string,
  body: string,
  keepalive: boolean
): Promise<void> {
  if (isMapSaveConflicted(mapId)) {
    throw new StaleMapSaveError("elsewhere");
  }
  const payload = JSON.parse(body) as EncryptedCanvasWrite;
  const saveSeq =
    typeof payload.saveSeq === "number" ? payload.saveSeq : claimSaveSeq(mapId);
  const stamped = JSON.stringify({ ...payload, saveSeq });
  const bytes = new TextEncoder().encode(stamped).length;
  const useKeepalive = keepalive && keepaliveFits(bytes);
  noteSaveSeqSent(mapId, saveSeq);
  const res = await fetch(`/api/maps/${mapId}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: stamped,
    keepalive: useKeepalive,
  });
  if (res.status === 409) {
    const reason = staleSaveReason(mapId, saveSeq);
    if (reason === "elsewhere") conflictedMapIds.add(mapId);
    throw new StaleMapSaveError(reason);
  }
  if (!res.ok) {
    throw new Error("Failed to save map");
  }
}

export async function createCanvasMap(
  snapshot: CanvasSnapshot
): Promise<{ id: string } & CanvasSnapshot> {
  await requireMasterKey();
  const masterKey = getMasterKey();
  if (!masterKey) throw new VaultLockedError();

  const dek = await generateMapDek(true);
  const wrappedMapKey = await wrapMapDek(dek, masterKey);
  const encrypted = await encryptCanvasSnapshot(snapshot, dek, wrappedMapKey);

  const res = await fetch("/api/maps", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(encrypted),
  });
  if (!res.ok) {
    throw new Error("Failed to create workspace");
  }
  const created = (await res.json()) as EncryptedCanvasRead;
  setMapDek(created.id, dek);
  rememberMapTitle(created.id, snapshot.title);
  rememberWrappedMapKey(created.id, created.wrappedMapKey ?? wrappedMapKey);
  return { id: created.id, ...snapshot };
}

export type DecryptedMapListItem = {
  id: string;
  title: string;
  createdAt: string | null;
  updatedAt: string | null;
  partCount: number;
  nodes: Array<{
    id: string;
    type: string;
    data?: { label?: string; image?: string };
  }>;
};

export async function listCanvasMaps(): Promise<DecryptedMapListItem[]> {
  await requireMasterKey();
  const res = await fetch("/api/maps");
  if (!res.ok) {
    throw new Error("Failed to fetch workspaces");
  }
  const records = (await res.json()) as EncryptedCanvasRead[];
  const items: DecryptedMapListItem[] = [];

  for (const record of records) {
    rememberWrappedMapKey(record.id, record.wrappedMapKey);
    let snapshot: CanvasSnapshot;
    if (record.legacyPlaintext && !record.ciphertext) {
      snapshot = normalizeCanvasSnapshot(record.legacyPlaintext);
      await saveCanvasMap(record.id, snapshot, null);
    } else {
      snapshot = await decryptEncryptedCanvas(record);
    }

    const partNodes = snapshot.nodes.filter((node) => node.type === "part");
    items.push({
      id: record.id,
      title: snapshot.title || "Untitled Map",
      createdAt:
        typeof record.createdAt === "string"
          ? record.createdAt
          : record.createdAt
            ? String(record.createdAt)
            : null,
      updatedAt:
        typeof record.updatedAt === "string"
          ? record.updatedAt
          : record.updatedAt
            ? String(record.updatedAt)
            : null,
      partCount: partNodes.length,
      nodes: partNodes.map((node) => ({
        id: node.id,
        type: String(node.type ?? "part"),
        data: {
          label:
            typeof node.data?.label === "string"
              ? node.data.label
              : typeof node.data?.name === "string"
                ? node.data.name
                : undefined,
          image:
            typeof node.data?.image === "string" ? node.data.image : undefined,
        },
      })),
    });
  }

  return items;
}

export async function deleteCanvasMap(mapId: string): Promise<void> {
  const res = await fetch(`/api/maps/${mapId}`, { method: "DELETE" });
  if (!res.ok) {
    throw new Error("Failed to delete workspace");
  }
  forgetCanvasMapMemory(mapId);
}
