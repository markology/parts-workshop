import type { Map, Prisma, PrismaClient } from "@prisma/client";
import { assertMapAccess, assertOwner } from "./access";
import { DalNotFoundError } from "./errors";

export type MapCreateInput = {
  title: string;
  nodes?: Prisma.InputJsonValue;
  edges?: Prisma.InputJsonValue;
  sidebarImpressions?: Prisma.InputJsonValue;
  thumbnail?: string | null;
  isSample?: boolean;
  wrappedMapKey?: string | null;
  ciphertext?: string | null;
  iv?: string | null;
  keyVersion?: number | null;
  schemaVersion?: number;
};

export type MapUpdateInput = Partial<MapCreateInput>;

export async function listMaps(
  db: PrismaClient,
  actorUserId: string,
  userId: string
): Promise<Map[]> {
  assertOwner(actorUserId, userId, "Cannot list another user's maps");
  return db.map.findMany({
    where: { userId },
    orderBy: { updatedAt: "desc" },
  });
}

export async function getMap(
  db: PrismaClient,
  actorUserId: string,
  mapId: string
): Promise<Map> {
  await assertMapAccess(db, actorUserId, mapId, "read");
  const map = await db.map.findUnique({ where: { id: mapId } });
  if (!map) {
    throw new DalNotFoundError("Map not found");
  }
  return map;
}

export async function createMap(
  db: PrismaClient,
  actorUserId: string,
  userId: string,
  data: MapCreateInput
): Promise<Map> {
  assertOwner(actorUserId, userId, "Cannot create a map for another user");

  return db.map.create({
    data: {
      userId,
      title: data.title,
      nodes: data.nodes ?? [],
      edges: data.edges ?? [],
      sidebarImpressions: data.sidebarImpressions ?? [],
      thumbnail: data.thumbnail ?? null,
      isSample: data.isSample ?? false,
      wrappedMapKey: data.wrappedMapKey ?? null,
      ciphertext: data.ciphertext ?? null,
      iv: data.iv ?? null,
      keyVersion: data.keyVersion ?? null,
      schemaVersion: data.schemaVersion ?? 1,
    },
  });
}

export async function updateMap(
  db: PrismaClient,
  actorUserId: string,
  mapId: string,
  data: MapUpdateInput
): Promise<Map> {
  await assertMapAccess(db, actorUserId, mapId, "write");
  return db.map.update({
    where: { id: mapId },
    data,
  });
}

export async function deleteMap(
  db: PrismaClient,
  actorUserId: string,
  mapId: string
): Promise<void> {
  // Deletion is owner-only even if an EDITOR share exists.
  const map = await db.map.findUnique({
    where: { id: mapId },
    select: { userId: true },
  });
  if (!map) {
    throw new DalNotFoundError("Map not found");
  }
  assertOwner(actorUserId, map.userId, "Only the map owner can delete it");
  await db.map.delete({ where: { id: mapId } });
}
