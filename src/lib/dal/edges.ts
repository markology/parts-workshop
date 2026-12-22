import type { Edge, PrismaClient } from "@prisma/client";
import { assertMapAccess } from "./access";
import { DalNotFoundError } from "./errors";

export type EdgeCreateInput = {
  id?: string;
  sourceNodeId: string;
  targetNodeId: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
  ciphertext?: string | null;
  iv?: string | null;
  keyVersion?: number | null;
  schemaVersion?: number;
};

export type EdgeUpdateInput = Partial<EdgeCreateInput>;

export async function listEdgesForMap(
  db: PrismaClient,
  actorUserId: string,
  mapId: string
): Promise<Edge[]> {
  await assertMapAccess(db, actorUserId, mapId, "read");
  return db.edge.findMany({
    where: { mapId },
    orderBy: { createdAt: "asc" },
  });
}

export async function getEdge(
  db: PrismaClient,
  actorUserId: string,
  edgeId: string
): Promise<Edge> {
  const edge = await db.edge.findUnique({ where: { id: edgeId } });
  if (!edge) {
    throw new DalNotFoundError("Edge not found");
  }
  await assertMapAccess(db, actorUserId, edge.mapId, "read");
  return edge;
}

export async function createEdge(
  db: PrismaClient,
  actorUserId: string,
  mapId: string,
  data: EdgeCreateInput
): Promise<Edge> {
  const { mapOwnerId } = await assertMapAccess(
    db,
    actorUserId,
    mapId,
    "write"
  );

  return db.edge.create({
    data: {
      ...(data.id ? { id: data.id } : {}),
      mapId,
      userId: mapOwnerId,
      sourceNodeId: data.sourceNodeId,
      targetNodeId: data.targetNodeId,
      sourceHandle: data.sourceHandle ?? null,
      targetHandle: data.targetHandle ?? null,
      ciphertext: data.ciphertext ?? null,
      iv: data.iv ?? null,
      keyVersion: data.keyVersion ?? null,
      schemaVersion: data.schemaVersion ?? 1,
    },
  });
}

export async function deleteEdgesForMap(
  db: PrismaClient,
  actorUserId: string,
  mapId: string
): Promise<void> {
  await assertMapAccess(db, actorUserId, mapId, "write");
  await db.edge.deleteMany({ where: { mapId } });
}

export async function updateEdge(
  db: PrismaClient,
  actorUserId: string,
  edgeId: string,
  data: EdgeUpdateInput
): Promise<Edge> {
  const edge = await db.edge.findUnique({ where: { id: edgeId } });
  if (!edge) {
    throw new DalNotFoundError("Edge not found");
  }
  await assertMapAccess(db, actorUserId, edge.mapId, "write");
  return db.edge.update({
    where: { id: edgeId },
    data,
  });
}

export async function deleteEdge(
  db: PrismaClient,
  actorUserId: string,
  edgeId: string
): Promise<void> {
  const edge = await db.edge.findUnique({ where: { id: edgeId } });
  if (!edge) {
    throw new DalNotFoundError("Edge not found");
  }
  await assertMapAccess(db, actorUserId, edge.mapId, "write");
  await db.edge.delete({ where: { id: edgeId } });
}
