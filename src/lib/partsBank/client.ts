/**
 * Browser Parts Bank client.
 * Encrypts user-level part profiles with the per-user Parts Bank DEK
 * before they leave the device. Never writes bank plaintext to localStorage.
 */

import {
  decryptPayload,
  encryptPayload,
} from "@/lib/crypto/payload";
import {
  generatePartsBankDek,
  getMasterKey,
  getPartsBankDek,
  setPartsBankDek,
  unwrapPartsBankDek,
  wrapPartsBankDek,
} from "@/lib/crypto";
import { ensureVaultUnlocked } from "@/lib/crypto/unlockVault";
import type { CanvasNodeLike, CanvasSnapshot } from "@/lib/canvasAdapter/types";
import { isPartNode } from "@/lib/canvasAdapter/nodeKind";
import {
  bankIdentityKey,
  bankPartIdFromNode,
  extractPartsBankPayload,
  isSavableBankPart,
  mergeBankPayload,
} from "./payload";
import type {
  DecryptedPartsBankEntry,
  EncryptedPartsBankWrite,
  PartsBankListItem,
  PartsBankPayload,
} from "./types";

export class PartsBankVaultLockedError extends Error {
  constructor() {
    super("Vault is locked");
    this.name = "PartsBankVaultLockedError";
  }
}

type PartsBankListResponse = {
  wrappedPartsBankKey: string | null;
  parts: PartsBankListItem[];
};

async function requireMasterKey(): Promise<CryptoKey> {
  const state = await ensureVaultUnlocked();
  if (state.status !== "unlocked") {
    throw new PartsBankVaultLockedError();
  }
  const masterKey = getMasterKey();
  if (!masterKey) {
    throw new PartsBankVaultLockedError();
  }
  return masterKey;
}

async function fetchBankList(): Promise<PartsBankListResponse> {
  const res = await fetch("/api/parts");
  if (!res.ok) {
    throw new Error("Failed to load Parts Bank");
  }
  return (await res.json()) as PartsBankListResponse;
}

async function persistWrappedPartsBankKey(
  wrappedPartsBankKey: string
): Promise<string> {
  const res = await fetch("/api/keys", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ wrappedPartsBankKey }),
  });
  if (!res.ok) {
    throw new Error("Failed to store Parts Bank key");
  }
  const bundle = (await res.json()) as { wrappedPartsBankKey?: string | null };
  return bundle.wrappedPartsBankKey ?? wrappedPartsBankKey;
}

export async function ensurePartsBankDek(
  wrappedFromList?: string | null
): Promise<CryptoKey> {
  const held = getPartsBankDek();
  if (held) return held;

  const masterKey = await requireMasterKey();
  let wrapped = wrappedFromList ?? null;
  if (!wrapped) {
    const list = await fetchBankList();
    wrapped = list.wrappedPartsBankKey;
  }

  if (wrapped) {
    const dek = await unwrapPartsBankDek(wrapped, masterKey, true);
    setPartsBankDek(dek);
    return dek;
  }

  const dek = await generatePartsBankDek(true);
  const wrappedNew = await wrapPartsBankDek(dek, masterKey);
  const stored = await persistWrappedPartsBankKey(wrappedNew);
  const ready =
    stored === wrappedNew
      ? dek
      : await unwrapPartsBankDek(stored, masterKey, true);
  setPartsBankDek(ready);
  return ready;
}

async function encryptBankPayload(
  payload: PartsBankPayload
): Promise<EncryptedPartsBankWrite> {
  const dek = await ensurePartsBankDek();
  return encryptPayload(payload, dek);
}

async function decryptBankRecord(
  record: PartsBankListItem,
  dek: CryptoKey
): Promise<DecryptedPartsBankEntry> {
  const payload = await decryptPayload<PartsBankPayload>(
    {
      ciphertext: record.ciphertext,
      iv: record.iv,
      keyVersion: record.keyVersion,
      schemaVersion: 1,
    },
    dek
  );
  return {
    ...payload,
    partId: record.id,
    appearanceCount: record.appearanceCount,
    updatedAt: record.updatedAt,
  };
}

export async function listPartsBank(): Promise<DecryptedPartsBankEntry[]> {
  await requireMasterKey();
  const list = await fetchBankList();
  const dek = await ensurePartsBankDek(list.wrappedPartsBankKey);
  const entries: DecryptedPartsBankEntry[] = [];
  for (const record of list.parts) {
    if (!record.ciphertext || !record.iv) continue;
    entries.push(await decryptBankRecord(record, dek));
  }
  return entries;
}

async function readExistingBankPayload(
  partId: string
): Promise<PartsBankPayload | null> {
  const res = await fetch(`/api/parts/${partId}`);
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error("Failed to read Parts Bank entry");
  }
  const record = (await res.json()) as {
    ciphertext?: string | null;
    iv?: string | null;
    keyVersion?: number | null;
  };
  if (!record.ciphertext || !record.iv) return null;
  const dek = await ensurePartsBankDek();
  return decryptPayload<PartsBankPayload>(
    {
      ciphertext: record.ciphertext,
      iv: record.iv,
      keyVersion: record.keyVersion ?? 1,
      schemaVersion: 1,
    },
    dek
  );
}

export async function savePartsBankEntry(
  payload: PartsBankPayload,
  existingPartId?: string | null
): Promise<string> {
  let toSave = payload;
  if (existingPartId) {
    const existing = await readExistingBankPayload(existingPartId);
    toSave = mergeBankPayload(payload, existing);
  }
  const encrypted = await encryptBankPayload(toSave);

  if (existingPartId) {
    const res = await fetch(`/api/parts/${existingPartId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(encrypted),
    });
    if (res.status === 404) {
      return savePartsBankEntry(payload, null);
    }
    if (!res.ok) {
      throw new Error("Failed to update Parts Bank entry");
    }
    const updated = (await res.json()) as { id: string };
    return updated.id;
  }

  const res = await fetch("/api/parts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(encrypted),
  });
  if (!res.ok) {
    throw new Error("Failed to save Parts Bank entry");
  }
  const created = (await res.json()) as { id: string };
  return created.id;
}

export async function deletePartsBankEntry(partId: string): Promise<void> {
  const res = await fetch(`/api/parts/${partId}`, { method: "DELETE" });
  if (!res.ok) {
    throw new Error("Failed to delete Parts Bank entry");
  }
}

function matchExistingBankId(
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

function livingProfileRank(payload: PartsBankPayload): number {
  return payload.scratchpad ||
    (payload.needs?.length ?? 0) > 0 ||
    (payload.fears?.length ?? 0) > 0 ||
    (Array.isArray(payload.Emotions) && payload.Emotions.length > 0)
    ? 0
    : 1;
}

export async function saveCanvasNodeToBank(
  node: CanvasNodeLike,
  existingEntries?: DecryptedPartsBankEntry[]
): Promise<string | null> {
  if (!isSavableBankPart(node)) return null;
  const payload = extractPartsBankPayload(node);
  const existingId =
    bankPartIdFromNode(node) ??
    matchExistingBankId(payload, existingEntries ?? (await listPartsBank()));
  return savePartsBankEntry(payload, existingId);
}

/**
 * Upsert named map parts into the user-level bank, deduped by partId
 * and then by name+type so seed parts do not create clutter.
 * Returns a snapshot whose part nodes carry the bank partId.
 */
export async function syncSnapshotPartsToBank(
  snapshot: CanvasSnapshot
): Promise<CanvasSnapshot> {
  const existing = await listPartsBank();
  const nodes: CanvasNodeLike[] = [];
  for (const node of snapshot.nodes) {
    if (!isPartNode(node) || !isSavableBankPart(node)) {
      nodes.push(node);
      continue;
    }
    try {
      const partId = await saveCanvasNodeToBank(node, existing);
      if (!partId) {
        nodes.push(node);
        continue;
      }
      const data = {
        ...(node.data ?? {}),
        partId,
      };
      nodes.push({
        ...node,
        partId,
        data,
      });
    } catch {
      nodes.push(node);
    }
  }
  return { ...snapshot, nodes };
}
