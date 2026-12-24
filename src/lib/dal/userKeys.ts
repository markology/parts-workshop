import type { Prisma, PrismaClient, UserKey } from "@prisma/client";
import { assertOwner } from "./access";
import { DalNotFoundError } from "./errors";

export type UserKeyCreateInput = {
  wrappedMasterKey: string;
  kmsWrappedMasterKey?: string | null;
  wrappedPartsBankKey?: string | null;
  wrappedJournalKey?: string | null;
  recoveryKeyHash?: string | null;
  keyVersion?: number;
};

export type UserKeyUpdateInput = {
  wrappedMasterKey?: string;
  kmsWrappedMasterKey?: string | null;
  wrappedPartsBankKey?: string | null;
  wrappedJournalKey?: string | null;
  recoveryKeyHash?: string | null;
  keyVersion?: number;
};

export async function getUserKey(
  db: PrismaClient,
  actorUserId: string,
  userId: string
): Promise<UserKey | null> {
  assertOwner(actorUserId, userId, "Cannot read another user's key material");
  return db.userKey.findUnique({ where: { userId } });
}

export async function upsertUserKey(
  db: PrismaClient,
  actorUserId: string,
  userId: string,
  data: UserKeyCreateInput
): Promise<UserKey> {
  assertOwner(actorUserId, userId, "Cannot write another user's key material");

  const payload: Prisma.UserKeyUncheckedCreateInput = {
    userId,
    wrappedMasterKey: data.wrappedMasterKey,
    kmsWrappedMasterKey: data.kmsWrappedMasterKey ?? null,
    wrappedPartsBankKey: data.wrappedPartsBankKey ?? null,
    wrappedJournalKey: data.wrappedJournalKey ?? null,
    recoveryKeyHash: data.recoveryKeyHash ?? null,
    keyVersion: data.keyVersion ?? 1,
  };

  return db.userKey.upsert({
    where: { userId },
    create: payload,
    update: {
      wrappedMasterKey: payload.wrappedMasterKey,
      kmsWrappedMasterKey: payload.kmsWrappedMasterKey,
      recoveryKeyHash: payload.recoveryKeyHash,
      keyVersion: payload.keyVersion,
      ...(data.wrappedPartsBankKey !== undefined
        ? { wrappedPartsBankKey: data.wrappedPartsBankKey }
        : {}),
      ...(data.wrappedJournalKey !== undefined
        ? { wrappedJournalKey: data.wrappedJournalKey }
        : {}),
    },
  });
}

/**
 * Store the AES-KW wrapped Parts Bank DEK. First writer wins so two tabs
 * cannot replace a key that already encrypts bank rows.
 */
export async function setWrappedPartsBankKeyIfAbsent(
  db: PrismaClient,
  actorUserId: string,
  userId: string,
  wrappedPartsBankKey: string
): Promise<UserKey> {
  assertOwner(actorUserId, userId, "Cannot write another user's key material");

  const existing = await db.userKey.findUnique({ where: { userId } });
  if (!existing) {
    throw new DalNotFoundError("UserKey not found");
  }
  if (existing.wrappedPartsBankKey) {
    return existing;
  }

  const updated = await db.userKey.updateMany({
    where: { userId, wrappedPartsBankKey: null },
    data: { wrappedPartsBankKey },
  });

  const record = await db.userKey.findUnique({ where: { userId } });
  if (!record) {
    throw new DalNotFoundError("UserKey not found");
  }
  void updated;
  return record;
}

/**
 * Store the AES-KW wrapped journal DEK. First writer wins so two tabs
 * cannot replace a key that already encrypts journal rows.
 */
export async function setWrappedJournalKeyIfAbsent(
  db: PrismaClient,
  actorUserId: string,
  userId: string,
  wrappedJournalKey: string
): Promise<UserKey> {
  assertOwner(actorUserId, userId, "Cannot write another user's key material");

  const existing = await db.userKey.findUnique({ where: { userId } });
  if (!existing) {
    throw new DalNotFoundError("UserKey not found");
  }
  if (existing.wrappedJournalKey) {
    return existing;
  }

  await db.userKey.updateMany({
    where: { userId, wrappedJournalKey: null },
    data: { wrappedJournalKey },
  });

  const record = await db.userKey.findUnique({ where: { userId } });
  if (!record) {
    throw new DalNotFoundError("UserKey not found");
  }
  return record;
}

export async function updateUserKey(
  db: PrismaClient,
  actorUserId: string,
  userId: string,
  data: UserKeyUpdateInput
): Promise<UserKey> {
  assertOwner(actorUserId, userId, "Cannot update another user's key material");

  const existing = await db.userKey.findUnique({ where: { userId } });
  if (!existing) {
    throw new DalNotFoundError("UserKey not found");
  }

  return db.userKey.update({
    where: { userId },
    data,
  });
}

export async function deleteUserKey(
  db: PrismaClient,
  actorUserId: string,
  userId: string
): Promise<void> {
  assertOwner(actorUserId, userId, "Cannot delete another user's key material");

  const existing = await db.userKey.findUnique({ where: { userId } });
  if (!existing) {
    throw new DalNotFoundError("UserKey not found");
  }

  await db.userKey.delete({ where: { userId } });
}
