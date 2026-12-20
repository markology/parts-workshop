import type { MapShare, MapShareRole, PrismaClient } from "@prisma/client";
import { assertOwner } from "./access";
import { DalAuthorizationError, DalNotFoundError } from "./errors";

export type MapShareCreateInput = {
  sharedWithUserId?: string | null;
  shareTokenHash?: string | null;
  role: MapShareRole;
  wrappedMapKey: string;
  partsSnapshotCiphertext?: string | null;
};

export type MapShareUpdateInput = {
  role?: MapShareRole;
  wrappedMapKey?: string;
  partsSnapshotCiphertext?: string | null;
  sharedWithUserId?: string | null;
  shareTokenHash?: string | null;
};

async function requireOwnedShare(
  db: PrismaClient,
  actorUserId: string,
  shareId: string
): Promise<MapShare> {
  const share = await db.mapShare.findUnique({ where: { id: shareId } });
  if (!share) {
    throw new DalNotFoundError("MapShare not found");
  }
  assertOwner(
    actorUserId,
    share.ownerUserId,
    "Only the map owner can manage shares"
  );
  return share;
}

export async function listSharesForMap(
  db: PrismaClient,
  actorUserId: string,
  mapId: string
): Promise<MapShare[]> {
  const map = await db.map.findUnique({
    where: { id: mapId },
    select: { userId: true },
  });
  if (!map) {
    throw new DalNotFoundError("Map not found");
  }
  assertOwner(actorUserId, map.userId, "Only the map owner can list shares");
  return db.mapShare.findMany({
    where: { mapId },
    orderBy: { createdAt: "desc" },
  });
}

export async function getMapShare(
  db: PrismaClient,
  actorUserId: string,
  shareId: string
): Promise<MapShare> {
  const share = await db.mapShare.findUnique({ where: { id: shareId } });
  if (!share) {
    throw new DalNotFoundError("MapShare not found");
  }

  const isOwner = share.ownerUserId === actorUserId;
  const isRecipient = share.sharedWithUserId === actorUserId;
  if (!isOwner && !isRecipient) {
    throw new DalAuthorizationError("Cannot view this share");
  }
  return share;
}

export async function createMapShare(
  db: PrismaClient,
  actorUserId: string,
  mapId: string,
  data: MapShareCreateInput
): Promise<MapShare> {
  const map = await db.map.findUnique({
    where: { id: mapId },
    select: { userId: true },
  });
  if (!map) {
    throw new DalNotFoundError("Map not found");
  }
  assertOwner(actorUserId, map.userId, "Only the map owner can create shares");

  return db.mapShare.create({
    data: {
      mapId,
      ownerUserId: map.userId,
      sharedWithUserId: data.sharedWithUserId ?? null,
      shareTokenHash: data.shareTokenHash ?? null,
      role: data.role,
      wrappedMapKey: data.wrappedMapKey,
      partsSnapshotCiphertext: data.partsSnapshotCiphertext ?? null,
    },
  });
}

export async function updateMapShare(
  db: PrismaClient,
  actorUserId: string,
  shareId: string,
  data: MapShareUpdateInput
): Promise<MapShare> {
  await requireOwnedShare(db, actorUserId, shareId);
  return db.mapShare.update({
    where: { id: shareId },
    data,
  });
}

export async function revokeMapShare(
  db: PrismaClient,
  actorUserId: string,
  shareId: string
): Promise<MapShare> {
  await requireOwnedShare(db, actorUserId, shareId);
  return db.mapShare.update({
    where: { id: shareId },
    data: { revokedAt: new Date() },
  });
}

export async function deleteMapShare(
  db: PrismaClient,
  actorUserId: string,
  shareId: string
): Promise<void> {
  await requireOwnedShare(db, actorUserId, shareId);
  await db.mapShare.delete({ where: { id: shareId } });
}
