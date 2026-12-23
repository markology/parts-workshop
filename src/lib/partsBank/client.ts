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
  bankPartIdFromNode,
  extractPartsBankPayload,
  isSavableBankPart,
  mergeBankPayload,
  toPartsBankPayload,
} from "./payload";
import {
  bankLinkRemovedFromBank,
  resolveCanonicalBankId,
  stampBankPartIdOnNode,
  zeroMapDuplicateBankIds,
} from "./canonical";
import { isActiveBankStatus } from "./transform";
import type {
  DecryptedPartsBankEntry,
  EncryptedPartsBankWrite,
  PartsBankListItem,
  PartsBankPayload,
  PartsBankStatus,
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
    mapIds: record.mapIds ?? [],
    status: record.status ?? "ACTIVE",
    fadedAt: record.fadedAt ?? null,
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

  const duplicateIds = zeroMapDuplicateBankIds(
    entries.filter((entry) => isActiveBankStatus(entry.status))
  );
  if (duplicateIds.length === 0) return entries;

  for (const partId of duplicateIds) {
    try {
      await deletePartsBankEntry(partId);
    } catch {
      // Keep the remaining canonical entries even if cleanup fails.
    }
  }
  const dropped = new Set(duplicateIds);
  return entries.filter((entry) => !dropped.has(entry.partId));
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
  existingPartId?: string | null,
  lifecycle?: { status?: PartsBankStatus; fadedAt?: string | null }
): Promise<string> {
  let toSave = payload;
  if (existingPartId) {
    const existing = await readExistingBankPayload(existingPartId);
    toSave = mergeBankPayload(payload, existing);
  }
  const encrypted = {
    ...(await encryptBankPayload(toSave)),
    ...(lifecycle?.status ? { status: lifecycle.status } : {}),
    ...(lifecycle && "fadedAt" in lifecycle ? { fadedAt: lifecycle.fadedAt } : {}),
  };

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

export async function saveCanvasNodeToBank(
  node: CanvasNodeLike,
  existingEntries?: DecryptedPartsBankEntry[]
): Promise<string | null> {
  if (!isSavableBankPart(node)) return null;
  const payload = extractPartsBankPayload(node);
  const all = existingEntries ?? (await listPartsBank());
  const linkedId = bankPartIdFromNode(node);
  if (linkedId) {
    const linked = all.find((entry) => entry.partId === linkedId);
    if (linked && !isActiveBankStatus(linked.status)) {
      return linkedId;
    }
    if (
      bankLinkRemovedFromBank(
        node,
        new Set(all.map((entry) => entry.partId))
      )
    ) {
      return null;
    }
    return savePartsBankEntry(payload, linkedId);
  }
  const active = all.filter((entry) => isActiveBankStatus(entry.status));
  const existingId = resolveCanonicalBankId(node, active);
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
      const stamped = stampBankPartIdOnNode(node, partId);
      nodes.push(stamped);
      const payload = extractPartsBankPayload(stamped);
      const existingIndex = existing.findIndex((entry) => entry.partId === partId);
      const nextEntry: DecryptedPartsBankEntry = {
        ...(existingIndex >= 0 ? existing[existingIndex] : payload),
        ...payload,
        partId,
        appearanceCount:
          existingIndex >= 0 ? existing[existingIndex]!.appearanceCount : 0,
        mapIds: existingIndex >= 0 ? existing[existingIndex]!.mapIds : [],
        status: existingIndex >= 0 ? existing[existingIndex]!.status : "ACTIVE",
        fadedAt: existingIndex >= 0 ? existing[existingIndex]!.fadedAt : null,
        updatedAt: new Date().toISOString(),
      };
      if (existingIndex >= 0) {
        existing[existingIndex] = nextEntry;
      } else {
        existing.push(nextEntry);
      }
    } catch {
      nodes.push(node);
    }
  }
  return { ...snapshot, nodes };
}

async function readBankEntry(
  partId: string
): Promise<DecryptedPartsBankEntry> {
  const entries = await listPartsBank();
  const entry = entries.find((item) => item.partId === partId);
  if (!entry) {
    throw new Error("Parts Bank entry not found");
  }
  return entry;
}

export async function shiftPartsBankEntry(
  partId: string,
  input: {
    name: string;
    partType?: string;
    customPartType?: string;
    scratchpad?: string;
    note?: string;
  }
): Promise<void> {
  const { shiftPartPayload } = await import("./transform");
  const entry = await readBankEntry(partId);
  await savePartsBankEntry(
    shiftPartPayload(toPartsBankPayload(entry), input),
    partId,
    { status: "ACTIVE" }
  );
}

export async function mergePartsBankEntries(
  partIds: string[],
  input: {
    name: string;
    partType?: string;
    customPartType?: string;
    note?: string;
  }
): Promise<string> {
  const { markMergedSource, mergePartPayloads } = await import("./transform");
  const entries = await listPartsBank();
  const sources = partIds.map((id) => {
    const entry = entries.find((item) => item.partId === id);
    if (!entry || !isActiveBankStatus(entry.status)) {
      throw new Error("Merge can only use active Parts Bank entries");
    }
    return toPartsBankPayload(entry);
  });
  const unified = mergePartPayloads(sources, input);
  const createdId = await savePartsBankEntry(unified, null, { status: "ACTIVE" });
  for (const partId of partIds) {
    const source = entries.find((item) => item.partId === partId);
    if (!source) continue;
    await savePartsBankEntry(
      markMergedSource(toPartsBankPayload(source), unified.name, input.note),
      partId,
      { status: "MERGED" }
    );
  }
  return createdId;
}

export async function splitPartsBankEntry(
  partId: string,
  results: Array<{ name: string; partType?: string; customPartType?: string }>,
  note?: string
): Promise<string[]> {
  const { splitPartPayloads } = await import("./transform");
  const source = await readBankEntry(partId);
  if (!isActiveBankStatus(source.status)) {
    throw new Error("Only active parts can be split");
  }
  const split = splitPartPayloads(toPartsBankPayload(source), results, note);
  const createdIds: string[] = [];
  for (const payload of split.created) {
    createdIds.push(await savePartsBankEntry(payload, null, { status: "ACTIVE" }));
  }
  await savePartsBankEntry(split.source, partId, { status: "SPLIT" });
  return createdIds;
}

export async function fadePartsBankEntry(
  partId: string,
  note?: string
): Promise<void> {
  const { fadePartPayload } = await import("./transform");
  const entry = await readBankEntry(partId);
  await savePartsBankEntry(fadePartPayload(toPartsBankPayload(entry), note), partId, {
    status: "FADED",
    fadedAt: new Date().toISOString(),
  });
}

export async function restorePartsBankEntry(
  partId: string,
  note?: string
): Promise<void> {
  const { restorePartPayload } = await import("./transform");
  const entry = await readBankEntry(partId);
  await savePartsBankEntry(
    restorePartPayload(toPartsBankPayload(entry), note),
    partId,
    {
      status: "ACTIVE",
      fadedAt: null,
    }
  );
}

export async function createPartsBankPart(input?: {
  name?: string;
  partType?: string;
  customPartType?: string;
  moodTheme?: string;
}): Promise<string> {
  const name = input?.name?.trim() || "New part";
  return savePartsBankEntry(
    {
      v: 1,
      name,
      label: name,
      partType: input?.partType?.trim() || "custom",
      customPartType: input?.customPartType,
      moodTheme: input?.moodTheme,
      pinned: false,
      scratchpad: "",
      needs: [],
      fears: [],
      insights: [],
      Emotions: [],
      Thoughts: [],
      Sensations: [],
      Behaviors: [],
      Others: [],
      customImpressionBuckets: {},
      history: [],
    },
    null,
    { status: "ACTIVE" }
  );
}

export async function setPartsBankPinned(
  partId: string,
  pinned: boolean
): Promise<void> {
  const entry = await readBankEntry(partId);
  await savePartsBankEntry(
    {
      ...toPartsBankPayload(entry),
      pinned,
    },
    partId
  );
}

export async function setPartsBankMood(
  partId: string,
  input: { moodTheme?: string; imageUrl?: string; image?: string }
): Promise<void> {
  const entry = await readBankEntry(partId);
  const imageUrl = input.imageUrl ?? input.image;
  await savePartsBankEntry(
    {
      ...toPartsBankPayload(entry),
      moodTheme: input.moodTheme ?? entry.moodTheme,
      imageUrl,
      image: imageUrl,
    },
    partId
  );
}

export async function updatePartsBankLivingProfile(
  partId: string,
  patch: Partial<
    Pick<
      PartsBankPayload,
      | "name"
      | "label"
      | "scratchpad"
      | "needs"
      | "fears"
      | "insights"
      | "Emotions"
      | "Thoughts"
      | "Sensations"
      | "Behaviors"
      | "Others"
      | "customImpressionBuckets"
      | "age"
      | "gender"
    >
  >
): Promise<void> {
  const entry = await readBankEntry(partId);
  if (!isActiveBankStatus(entry.status)) {
    throw new Error("Only active parts can be edited in a Focus Session");
  }
  const nextName = patch.name?.trim() || patch.label?.trim() || entry.name;
  await savePartsBankEntry(
    {
      ...toPartsBankPayload(entry),
      ...patch,
      name: nextName,
      label: nextName,
    },
    partId
  );
}

export async function createWorkspaceFromBankParts(
  partIds: string[],
  mode: "light" | "full"
): Promise<{ id: string }> {
  const { buildWorkspaceSnapshotFromBankParts } = await import("./workspace");
  const { createCanvasMap } = await import("@/lib/canvasAdapter/client");
  const entries = (await listPartsBank()).filter(
    (entry) => partIds.includes(entry.partId) && isActiveBankStatus(entry.status)
  );
  if (entries.length === 0) {
    throw new Error("Pick at least one active part");
  }
  const snapshot = buildWorkspaceSnapshotFromBankParts(entries, mode);
  const created = await createCanvasMap(snapshot);
  return { id: created.id };
}
