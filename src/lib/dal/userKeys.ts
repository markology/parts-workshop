import type { Prisma, PrismaClient, UserKey } from "@prisma/client";
import { assertOwner } from "./access";
import { DalNotFoundError } from "./errors";

export type UserKeyCreateInput = {
  wrappedMasterKey: string;
  kmsWrappedMasterKey?: string | null;
  recoveryKeyHash?: string | null;
  keyVersion?: number;
};

export type UserKeyUpdateInput = {
  wrappedMasterKey?: string;
  kmsWrappedMasterKey?: string | null;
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
    },
  });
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
