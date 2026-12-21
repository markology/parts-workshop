import type { JournalEntry, Prisma, PrismaClient } from "@prisma/client";
import { assertMapAccess, assertOwner } from "./access";
import { DalNotFoundError } from "./errors";

export type JournalCreateInput = {
  title?: string | null;
  content?: string | null;
  contentJson?: Prisma.InputJsonValue;
  contentText?: string | null;
  contentHtml?: string | null;
  contentVersion?: number;
  journalType?: string | null;
  speakers?: string[];
  conflictId?: string | null;
  mapId?: string | null;
  nodeId?: string | null;
  partId?: string | null;
  ciphertext?: string | null;
  iv?: string | null;
  keyVersion?: number | null;
  schemaVersion?: number;
};

export type JournalUpdateInput = Partial<JournalCreateInput>;

async function assertJournalAccess(
  db: PrismaClient,
  actorUserId: string,
  entry: Pick<JournalEntry, "userId" | "mapId">,
  mode: "read" | "write"
): Promise<void> {
  if (entry.mapId) {
    await assertMapAccess(db, actorUserId, entry.mapId, mode);
    return;
  }
  assertOwner(
    actorUserId,
    entry.userId,
    "Cannot access another user's journal entry"
  );
}

export async function listJournalsForUser(
  db: PrismaClient,
  actorUserId: string,
  userId: string
): Promise<JournalEntry[]> {
  assertOwner(actorUserId, userId, "Cannot list another user's journals");
  return db.journalEntry.findMany({
    where: { userId },
    orderBy: { updatedAt: "desc" },
  });
}

export async function listJournalsForMap(
  db: PrismaClient,
  actorUserId: string,
  mapId: string
): Promise<JournalEntry[]> {
  await assertMapAccess(db, actorUserId, mapId, "read");
  return db.journalEntry.findMany({
    where: { mapId },
    orderBy: { updatedAt: "desc" },
  });
}

export async function getJournalEntry(
  db: PrismaClient,
  actorUserId: string,
  entryId: string
): Promise<JournalEntry> {
  const entry = await db.journalEntry.findUnique({ where: { id: entryId } });
  if (!entry) {
    throw new DalNotFoundError("Journal entry not found");
  }
  await assertJournalAccess(db, actorUserId, entry, "read");
  return entry;
}

export async function createJournalEntry(
  db: PrismaClient,
  actorUserId: string,
  userId: string,
  data: JournalCreateInput
): Promise<JournalEntry> {
  if (data.mapId) {
    const { mapOwnerId } = await assertMapAccess(
      db,
      actorUserId,
      data.mapId,
      "write"
    );
    // Persist under map owner so ownership stays consistent with the map.
    userId = mapOwnerId;
  } else {
    assertOwner(actorUserId, userId, "Cannot create a journal for another user");
  }

  return db.journalEntry.create({
    data: {
      userId,
      title: data.title ?? null,
      content: data.content ?? null,
      contentJson: data.contentJson,
      contentText: data.contentText ?? null,
      contentHtml: data.contentHtml ?? null,
      contentVersion: data.contentVersion ?? 1,
      journalType: data.journalType ?? null,
      speakers: data.speakers ?? [],
      conflictId: data.conflictId ?? null,
      mapId: data.mapId ?? null,
      nodeId: data.nodeId ?? null,
      partId: data.partId ?? null,
      ciphertext: data.ciphertext ?? null,
      iv: data.iv ?? null,
      keyVersion: data.keyVersion ?? null,
      schemaVersion: data.schemaVersion ?? 1,
    },
  });
}

export async function updateJournalEntry(
  db: PrismaClient,
  actorUserId: string,
  entryId: string,
  data: JournalUpdateInput
): Promise<JournalEntry> {
  const entry = await db.journalEntry.findUnique({ where: { id: entryId } });
  if (!entry) {
    throw new DalNotFoundError("Journal entry not found");
  }
  await assertJournalAccess(db, actorUserId, entry, "write");
  return db.journalEntry.update({
    where: { id: entryId },
    data,
  });
}

export async function deleteJournalEntry(
  db: PrismaClient,
  actorUserId: string,
  entryId: string
): Promise<void> {
  const entry = await db.journalEntry.findUnique({ where: { id: entryId } });
  if (!entry) {
    throw new DalNotFoundError("Journal entry not found");
  }
  await assertJournalAccess(db, actorUserId, entry, "write");
  await db.journalEntry.delete({ where: { id: entryId } });
}
