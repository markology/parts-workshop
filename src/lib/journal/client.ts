/**
 * Browser journal client.
 * Encrypts journal payloads with the per-user journal DEK before they leave
 * the device. Never writes journal plaintext to localStorage.
 */

import {
  decryptPayload,
  encryptPayload,
} from "@/lib/crypto/payload";
import {
  generateJournalDek,
  getJournalDek,
  getMasterKey,
  setJournalDek,
  unwrapJournalDek,
  wrapJournalDek,
} from "@/lib/crypto";
import { ensureVaultUnlocked } from "@/lib/crypto/unlockVault";
import {
  sealLegacyJournalPayload,
  toJournalPayload,
} from "./payload";
import { normalizeJournalType } from "@/features/workspace/utils/journalType";
import type { JournalType } from "@/features/workspace/types/Journal";
import type {
  DecryptedJournalEntry,
  EncryptedJournalRecord,
  EncryptedJournalWrite,
  JournalListResponse,
  JournalPayload,
} from "./types";

export class JournalVaultLockedError extends Error {
  constructor() {
    super("Vault is locked");
    this.name = "JournalVaultLockedError";
  }
}

let convertAllInFlight: Promise<void> | null = null;

export function clearJournalAdapterMemory(): void {
  convertAllInFlight = null;
}

async function requireMasterKey(): Promise<CryptoKey> {
  const state = await ensureVaultUnlocked();
  if (state.status !== "unlocked") {
    clearJournalAdapterMemory();
    throw new JournalVaultLockedError();
  }
  const masterKey = getMasterKey();
  if (!masterKey) {
    clearJournalAdapterMemory();
    throw new JournalVaultLockedError();
  }
  return masterKey;
}

async function persistWrappedJournalKey(
  wrappedJournalKey: string
): Promise<string> {
  const res = await fetch("/api/keys", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ wrappedJournalKey }),
  });
  if (!res.ok) {
    throw new Error("Failed to store journal key");
  }
  const bundle = (await res.json()) as { wrappedJournalKey?: string | null };
  return bundle.wrappedJournalKey ?? wrappedJournalKey;
}

export async function ensureJournalDek(
  wrappedFromList?: string | null
): Promise<CryptoKey> {
  const held = getJournalDek();
  if (held) return held;

  const masterKey = await requireMasterKey();
  let wrapped = wrappedFromList ?? null;
  if (!wrapped) {
    const res = await fetch("/api/keys");
    if (!res.ok) {
      throw new Error("Failed to load journal key");
    }
    const bundle = (await res.json()) as { wrappedJournalKey?: string | null };
    wrapped = bundle.wrappedJournalKey ?? null;
  }

  if (wrapped) {
    const dek = await unwrapJournalDek(wrapped, masterKey, true);
    setJournalDek(dek);
    return dek;
  }

  const dek = await generateJournalDek(true);
  const wrappedNew = await wrapJournalDek(dek, masterKey);
  const stored = await persistWrappedJournalKey(wrappedNew);
  const ready =
    stored === wrappedNew
      ? dek
      : await unwrapJournalDek(stored, masterKey, true);
  setJournalDek(ready);
  return ready;
}

async function encryptJournalPayload(
  payload: JournalPayload
): Promise<EncryptedJournalWrite> {
  const dek = await ensureJournalDek();
  return encryptPayload(payload, dek);
}

function decryptedFromPayload(
  record: EncryptedJournalRecord,
  payload: JournalPayload
): DecryptedJournalEntry {
  return {
    id: record.id,
    userId: record.userId,
    title: payload.title,
    content: payload.content,
    contentJson: payload.contentJson,
    contentText: payload.contentText,
    contentHtml: payload.contentHtml,
    contentVersion: record.contentVersion,
    journalType: normalizeJournalType(record.journalType),
    speakers: payload.speakers,
    nodeId: record.nodeId,
    mapId: record.mapId,
    partId: record.partId,
    conflictId: record.conflictId,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export async function decryptJournalRecord(
  record: EncryptedJournalRecord,
  dek?: CryptoKey
): Promise<DecryptedJournalEntry> {
  if (record.ciphertext && record.iv) {
    const key = dek ?? (await ensureJournalDek());
    const payload = await decryptPayload<JournalPayload>(
      {
        ciphertext: record.ciphertext,
        iv: record.iv,
        keyVersion: record.keyVersion ?? 1,
        schemaVersion: 1,
      },
      key
    );
    return decryptedFromPayload(record, toJournalPayload(payload));
  }

  if (record.legacyPlaintext) {
    return decryptedFromPayload(
      record,
      toJournalPayload(record.legacyPlaintext)
    );
  }

  return decryptedFromPayload(record, toJournalPayload({}));
}

async function fetchJournalList(
  url: string
): Promise<JournalListResponse> {
  const res = await fetch(url);
  if (res.status === 404) {
    return { wrappedJournalKey: null, entries: [] };
  }
  if (!res.ok) {
    throw new Error("Failed to load journal entries");
  }
  const data = (await res.json()) as JournalListResponse | EncryptedJournalRecord;
  if (data && typeof data === "object" && "entries" in data) {
    return data as JournalListResponse;
  }
  const record = data as EncryptedJournalRecord;
  return {
    wrappedJournalKey: null,
    entries: record?.id ? [record] : [],
  };
}

async function decryptRecords(
  list: JournalListResponse
): Promise<DecryptedJournalEntry[]> {
  await requireMasterKey();
  const dek = await ensureJournalDek(list.wrappedJournalKey);
  const decrypted: DecryptedJournalEntry[] = [];
  for (const record of list.entries) {
    decrypted.push(await decryptJournalRecord(record, dek));
  }
  return decrypted.sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );
}

export async function convertLegacyJournalRecord(
  record: EncryptedJournalRecord
): Promise<boolean> {
  if (record.ciphertext && record.iv) return true;
  if (!record.legacyPlaintext) return true;

  try {
    const dek = await ensureJournalDek();
    const sealed = await sealLegacyJournalPayload(record.legacyPlaintext, dek);
    if (!sealed) {
      return false;
    }

    const res = await fetch(`/api/journal/entry/${record.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...sealed.encrypted,
        convertLegacy: true,
        expectedUpdatedAt: record.updatedAt,
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function convertAllLegacyJournalEntries(): Promise<void> {
  if (convertAllInFlight) return convertAllInFlight;

  convertAllInFlight = (async () => {
    try {
      await requireMasterKey();
      const list = await fetchJournalList("/api/journal/all");
      await ensureJournalDek(list.wrappedJournalKey);
      for (const record of list.entries) {
        if (!record.ciphertext && record.legacyPlaintext) {
          await convertLegacyJournalRecord(record);
        }
      }
    } catch {
      // Leave remaining plaintext rows readable for the next unlocked load.
    } finally {
      convertAllInFlight = null;
    }
  })();

  return convertAllInFlight;
}

function scheduleLegacyConversion(): void {
  if (typeof window === "undefined") return;
  void convertAllLegacyJournalEntries();
}

export async function listAllJournalEntries(): Promise<DecryptedJournalEntry[]> {
  const list = await fetchJournalList("/api/journal/all");
  const decrypted = await decryptRecords(list);
  scheduleLegacyConversion();
  return decrypted;
}

export async function listGlobalJournalHistory(): Promise<
  DecryptedJournalEntry[]
> {
  const list = await fetchJournalList("/api/journal/global?history=true");
  const decrypted = await decryptRecords(list);
  scheduleLegacyConversion();
  return decrypted;
}

export async function listNodeJournalHistory(
  nodeId: string
): Promise<DecryptedJournalEntry[]> {
  const list = await fetchJournalList(
    `/api/journal/node/${encodeURIComponent(nodeId)}?history=true`
  );
  const decrypted = await decryptRecords(list);
  scheduleLegacyConversion();
  return decrypted;
}

export async function loadLatestJournalEntry(options: {
  nodeId?: string | null;
}): Promise<DecryptedJournalEntry | null> {
  const url = options.nodeId
    ? `/api/journal/node/${encodeURIComponent(options.nodeId)}?createIfMissing=false`
    : "/api/journal/global?createIfMissing=false";
  const res = await fetch(url);
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error("Failed to load journal entry");
  }
  const record = (await res.json()) as EncryptedJournalRecord;
  await requireMasterKey();
  const decrypted = await decryptJournalRecord(record);
  scheduleLegacyConversion();
  return decrypted;
}

export async function saveJournalEntry(input: {
  nodeId?: string | null;
  title?: string | null;
  content?: string | null;
  contentJson: unknown;
  contentText?: string | null;
  contentHtml?: string | null;
  speakers?: string[];
  journalType?: JournalType | null;
  entryId?: string;
  createNewVersion?: boolean;
  mapId?: string | null;
}): Promise<DecryptedJournalEntry> {
  await requireMasterKey();
  const payload = toJournalPayload({
    title: input.title ?? null,
    content: input.content ?? null,
    contentJson: input.contentJson,
    contentText: input.contentText ?? null,
    contentHtml: input.contentHtml ?? null,
    speakers: input.speakers ?? [],
  });
  const encrypted = await encryptJournalPayload(payload);
  const url = input.nodeId
    ? `/api/journal/node/${encodeURIComponent(input.nodeId)}`
    : "/api/journal/global";

  const shouldCreateNew = input.createNewVersion || !input.entryId;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...encrypted,
      journalType: input.journalType ?? undefined,
      entryId: shouldCreateNew ? undefined : input.entryId,
      createNewVersion: shouldCreateNew,
      ...(input.nodeId && input.mapId ? { mapId: input.mapId } : {}),
    }),
  });
  if (!res.ok) {
    const errorText = await res.text();
    let errorMessage = "Had trouble saving journal entry";
    try {
      const errorJson = JSON.parse(errorText) as { error?: string };
      errorMessage = errorJson.error || errorMessage;
    } catch {
      errorMessage = errorText || errorMessage;
    }
    throw new Error(`${errorMessage} (${res.status})`);
  }

  const record = (await res.json()) as EncryptedJournalRecord;
  return decryptJournalRecord(record);
}

export async function deleteJournalEntry(input: {
  entryId?: string;
  nodeId?: string | null;
}): Promise<void> {
  const baseUrl = input.nodeId
    ? `/api/journal/node/${encodeURIComponent(input.nodeId)}`
    : "/api/journal/global";
  const url =
    input.entryId && input.entryId.length > 0
      ? `${baseUrl}?entryId=${encodeURIComponent(input.entryId)}`
      : baseUrl;
  const res = await fetch(url, { method: "DELETE" });
  if (!res.ok && res.status !== 204) {
    throw new Error("Failed to delete journal entry");
  }
}

export async function deleteJournalEntries(ids: string[]): Promise<number> {
  const res = await fetch("/api/journal/delete-many", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ids }),
  });
  if (!res.ok) {
    throw new Error("Failed to delete journal entries");
  }
  const data = (await res.json()) as { deleted?: number };
  return data.deleted ?? 0;
}

export async function decryptJournalRecords(
  records: unknown[]
): Promise<DecryptedJournalEntry[]> {
  if (!records.length) return [];
  await requireMasterKey();
  const dek = await ensureJournalDek();
  const decrypted: DecryptedJournalEntry[] = [];
  for (const value of records) {
    if (!value || typeof value !== "object") continue;
    decrypted.push(
      await decryptJournalRecord(value as EncryptedJournalRecord, dek)
    );
  }
  scheduleLegacyConversion();
  return decrypted;
}
