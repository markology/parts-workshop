import { Prisma, type JournalEntry, type PrismaClient } from "@prisma/client";
import * as journals from "@/lib/dal/journals";
import * as userKeys from "@/lib/dal/userKeys";
import { assertOwner } from "@/lib/dal/access";
import { DalAuthorizationError, DalNotFoundError } from "@/lib/dal/errors";
import { normalizeJournalType } from "@/features/workspace/utils/journalType";
import {
  extractLegacyPlaintext,
  hasLegacyPlaintext,
} from "./payload";
import type {
  EncryptedJournalConvert,
  EncryptedJournalRecord,
  EncryptedJournalWrite,
  JournalListResponse,
} from "./types";

export class JournalPayloadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "JournalPayloadError";
  }
}

const PLAINTEXT_FIELDS = [
  "title",
  "content",
  "contentJson",
  "contentText",
  "contentHtml",
  "speakers",
] as const;

const ENCRYPTED_PLAINTEXT_WIPE = {
  title: null,
  content: null,
  contentJson: Prisma.DbNull,
  contentText: null,
  contentHtml: null,
  speakers: [] as string[],
};

function asIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

export function assertEncryptedJournalWrite(
  body: unknown
): EncryptedJournalWrite {
  if (!body || typeof body !== "object") {
    throw new JournalPayloadError("Encrypted journal payload required");
  }
  const value = body as Record<string, unknown>;
  for (const field of PLAINTEXT_FIELDS) {
    if (field in value && value[field] != null && value[field] !== "") {
      if (field === "speakers" && Array.isArray(value[field]) && value[field].length === 0) {
        continue;
      }
      throw new JournalPayloadError(
        "Journal routes only accept ciphertext for sensitive fields"
      );
    }
  }
  if (
    typeof value.ciphertext !== "string" ||
    typeof value.iv !== "string" ||
    !value.ciphertext ||
    !value.iv
  ) {
    throw new JournalPayloadError("ciphertext and iv are required");
  }
  if (value.schemaVersion != null && value.schemaVersion !== 1) {
    throw new JournalPayloadError("Unsupported journal schemaVersion");
  }

  return {
    ciphertext: value.ciphertext,
    iv: value.iv,
    keyVersion: typeof value.keyVersion === "number" ? value.keyVersion : 1,
    schemaVersion: 1,
    journalType: normalizeJournalType(value.journalType),
    nodeId: typeof value.nodeId === "string" ? value.nodeId : undefined,
    mapId: typeof value.mapId === "string" ? value.mapId : undefined,
    partId: typeof value.partId === "string" ? value.partId : undefined,
    conflictId:
      typeof value.conflictId === "string" ? value.conflictId : undefined,
  };
}

export function assertEncryptedJournalConvert(
  body: unknown
): EncryptedJournalConvert {
  const write = assertEncryptedJournalWrite(body);
  const expectedUpdatedAt =
    body && typeof body === "object"
      ? (body as Record<string, unknown>).expectedUpdatedAt
      : undefined;
  if (typeof expectedUpdatedAt !== "string" || !expectedUpdatedAt) {
    throw new JournalPayloadError("expectedUpdatedAt is required");
  }
  return { ...write, expectedUpdatedAt };
}

export function toEncryptedJournalRecord(
  entry: JournalEntry,
  actorUserId: string
): EncryptedJournalRecord {
  const record: EncryptedJournalRecord = {
    id: entry.id,
    userId: entry.userId,
    nodeId: entry.nodeId,
    mapId: entry.mapId,
    partId: entry.partId,
    conflictId: entry.conflictId,
    journalType: entry.journalType,
    contentVersion: entry.contentVersion,
    ciphertext: entry.ciphertext,
    iv: entry.iv,
    keyVersion: entry.keyVersion,
    schemaVersion: entry.schemaVersion,
    createdAt: asIso(entry.createdAt),
    updatedAt: asIso(entry.updatedAt),
  };

  if (
    entry.userId === actorUserId &&
    hasLegacyPlaintext(entry)
  ) {
    record.legacyPlaintext = extractLegacyPlaintext(entry);
  }

  return record;
}

export async function listEncryptedJournals(
  db: PrismaClient,
  actorUserId: string,
  filter?: { nodeId?: string | null }
): Promise<JournalListResponse> {
  const [record, entries] = await Promise.all([
    userKeys.getUserKey(db, actorUserId, actorUserId),
    journals.listJournalsForUser(db, actorUserId, actorUserId),
  ]);

  const filtered =
    filter && "nodeId" in filter
      ? entries.filter((entry) =>
          filter.nodeId === null
            ? entry.nodeId === null
            : entry.nodeId === filter.nodeId
        )
      : entries;

  return {
    wrappedJournalKey: record?.wrappedJournalKey ?? null,
    entries: filtered.map((entry) =>
      toEncryptedJournalRecord(entry, actorUserId)
    ),
  };
}

export async function getEncryptedJournal(
  db: PrismaClient,
  actorUserId: string,
  entryId: string
): Promise<EncryptedJournalRecord> {
  const entry = await journals.getJournalEntry(db, actorUserId, entryId);
  if (entry.userId !== actorUserId) {
    throw new DalAuthorizationError("Cannot read another user's journal entry");
  }
  return toEncryptedJournalRecord(entry, actorUserId);
}

async function assertOwnedMapId(
  db: PrismaClient,
  actorUserId: string,
  mapId: string | null | undefined
): Promise<void> {
  if (!mapId) return;
  const map = await db.map.findUnique({
    where: { id: mapId },
    select: { userId: true },
  });
  if (!map) {
    throw new DalNotFoundError("Map not found");
  }
  assertOwner(actorUserId, map.userId, "Cannot attach a journal to another user's map");
}

export async function createEncryptedJournal(
  db: PrismaClient,
  actorUserId: string,
  body: unknown,
  defaults?: { nodeId?: string | null }
): Promise<EncryptedJournalRecord> {
  const payload = assertEncryptedJournalWrite(body);
  await assertOwnedMapId(db, actorUserId, payload.mapId);
  const created = await journals.createJournalEntry(
    db,
    actorUserId,
    actorUserId,
    {
      ...ENCRYPTED_PLAINTEXT_WIPE,
      contentJson: undefined,
      journalType: payload.journalType ?? "normal",
      nodeId:
        defaults && "nodeId" in defaults
          ? defaults.nodeId ?? null
          : payload.nodeId ?? null,
      mapId: payload.mapId ?? null,
      partId: payload.partId ?? null,
      conflictId: payload.conflictId ?? null,
      ciphertext: payload.ciphertext,
      iv: payload.iv,
      keyVersion: payload.keyVersion,
      schemaVersion: payload.schemaVersion,
    }
  );

  // Prisma create with contentJson undefined leaves the column unset; force SQL NULL.
  const wiped = await db.journalEntry.update({
    where: { id: created.id },
    data: {
      ...ENCRYPTED_PLAINTEXT_WIPE,
      updatedAt: created.updatedAt,
    },
  });

  return toEncryptedJournalRecord(wiped, actorUserId);
}

export async function updateEncryptedJournal(
  db: PrismaClient,
  actorUserId: string,
  entryId: string,
  body: unknown,
  scope?: { nodeId?: string | null }
): Promise<EncryptedJournalRecord> {
  const payload = assertEncryptedJournalWrite(body);
  await assertOwnedMapId(db, actorUserId, payload.mapId);
  const existing = await journals.getJournalEntry(db, actorUserId, entryId);
  if (existing.userId !== actorUserId) {
    throw new DalAuthorizationError(
      "Cannot update another user's journal entry"
    );
  }
  if (scope && "nodeId" in scope && existing.nodeId !== scope.nodeId) {
    throw new DalNotFoundError("Journal entry not found");
  }

  const updated = await db.journalEntry.update({
    where: { id: entryId },
    data: {
      ...ENCRYPTED_PLAINTEXT_WIPE,
      journalType: payload.journalType ?? existing.journalType,
      ciphertext: payload.ciphertext,
      iv: payload.iv,
      keyVersion: payload.keyVersion,
      schemaVersion: payload.schemaVersion,
      ...(payload.mapId ? { mapId: payload.mapId } : {}),
    },
  });
  return toEncryptedJournalRecord(updated, actorUserId);
}

export async function convertLegacyJournal(
  db: PrismaClient,
  actorUserId: string,
  entryId: string,
  body: unknown
): Promise<EncryptedJournalRecord> {
  const payload = assertEncryptedJournalConvert(body);
  const existing = await journals.getJournalEntry(db, actorUserId, entryId);
  if (existing.userId !== actorUserId) {
    throw new DalAuthorizationError(
      "Cannot convert another user's journal entry"
    );
  }

  if (existing.ciphertext && existing.iv) {
    return toEncryptedJournalRecord(existing, actorUserId);
  }

  const expected = new Date(payload.expectedUpdatedAt);
  if (Number.isNaN(expected.getTime())) {
    throw new JournalPayloadError("expectedUpdatedAt is invalid");
  }
  if (existing.updatedAt.getTime() !== expected.getTime()) {
    throw new JournalPayloadError(
      "Journal entry changed before encryption finished"
    );
  }

  const result = await db.journalEntry.updateMany({
    where: {
      id: entryId,
      userId: actorUserId,
      ciphertext: null,
      updatedAt: existing.updatedAt,
    },
    data: {
      ...ENCRYPTED_PLAINTEXT_WIPE,
      ciphertext: payload.ciphertext,
      iv: payload.iv,
      keyVersion: payload.keyVersion,
      schemaVersion: payload.schemaVersion,
      updatedAt: existing.updatedAt,
    },
  });

  const current = await db.journalEntry.findUnique({ where: { id: entryId } });
  if (!current || current.userId !== actorUserId) {
    throw new DalNotFoundError("Journal entry not found");
  }

  if (result.count === 0) {
    if (current.ciphertext && current.iv) {
      return toEncryptedJournalRecord(current, actorUserId);
    }
    throw new JournalPayloadError(
      "Journal entry changed before encryption finished"
    );
  }

  return toEncryptedJournalRecord(current, actorUserId);
}

export async function deleteEncryptedJournal(
  db: PrismaClient,
  actorUserId: string,
  entryId: string,
  scope?: { nodeId?: string | null }
): Promise<void> {
  const existing = await journals.getJournalEntry(db, actorUserId, entryId);
  if (existing.userId !== actorUserId) {
    throw new DalAuthorizationError(
      "Cannot delete another user's journal entry"
    );
  }
  if (scope && "nodeId" in scope && existing.nodeId !== scope.nodeId) {
    throw new DalNotFoundError("Journal entry not found");
  }
  await journals.deleteJournalEntry(db, actorUserId, entryId);
}

export async function deleteEncryptedJournals(
  db: PrismaClient,
  actorUserId: string,
  filter: { ids?: string[]; nodeId?: string | null }
): Promise<number> {
  if (filter.ids) {
    const result = await db.journalEntry.deleteMany({
      where: { id: { in: filter.ids }, userId: actorUserId },
    });
    return result.count;
  }

  const result = await db.journalEntry.deleteMany({
    where: {
      userId: actorUserId,
      ...(filter.nodeId === undefined ? {} : { nodeId: filter.nodeId }),
    },
  });
  return result.count;
}

export { DalAuthorizationError, DalNotFoundError };
