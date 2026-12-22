import type { Node, NodeKind, PrismaClient } from "@prisma/client";
import { assertMapAccess } from "./access";
import { DalNotFoundError } from "./errors";

export type NodeCreateInput = {
  id?: string;
  kind: NodeKind;
  ciphertext: string;
  iv: string;
  partId?: string | null;
  keyVersion?: number;
  schemaVersion?: number;
};

export type NodeUpdateInput = Partial<NodeCreateInput>;

export async function listNodesForMap(
  db: PrismaClient,
  actorUserId: string,
  mapId: string
): Promise<Node[]> {
  await assertMapAccess(db, actorUserId, mapId, "read");
  return db.node.findMany({
    where: { mapId },
    orderBy: { createdAt: "asc" },
  });
}

export async function getNode(
  db: PrismaClient,
  actorUserId: string,
  nodeId: string
): Promise<Node> {
  const node = await db.node.findUnique({ where: { id: nodeId } });
  if (!node) {
    throw new DalNotFoundError("Node not found");
  }
  await assertMapAccess(db, actorUserId, node.mapId, "read");
  return node;
}

export async function createNode(
  db: PrismaClient,
  actorUserId: string,
  mapId: string,
  data: NodeCreateInput
): Promise<Node> {
  const { mapOwnerId } = await assertMapAccess(
    db,
    actorUserId,
    mapId,
    "write"
  );

  return db.node.create({
    data: {
      ...(data.id ? { id: data.id } : {}),
      mapId,
      userId: mapOwnerId,
      kind: data.kind,
      partId: data.partId ?? null,
      ciphertext: data.ciphertext,
      iv: data.iv,
      keyVersion: data.keyVersion ?? 1,
      schemaVersion: data.schemaVersion ?? 1,
    },
  });
}

export async function deleteNodesForMap(
  db: PrismaClient,
  actorUserId: string,
  mapId: string
): Promise<void> {
  await assertMapAccess(db, actorUserId, mapId, "write");
  await db.node.deleteMany({ where: { mapId } });
}

export async function updateNode(
  db: PrismaClient,
  actorUserId: string,
  nodeId: string,
  data: NodeUpdateInput
): Promise<Node> {
  const node = await db.node.findUnique({ where: { id: nodeId } });
  if (!node) {
    throw new DalNotFoundError("Node not found");
  }
  await assertMapAccess(db, actorUserId, node.mapId, "write");
  return db.node.update({
    where: { id: nodeId },
    data,
  });
}

export async function deleteNode(
  db: PrismaClient,
  actorUserId: string,
  nodeId: string
): Promise<void> {
  const node = await db.node.findUnique({ where: { id: nodeId } });
  if (!node) {
    throw new DalNotFoundError("Node not found");
  }
  await assertMapAccess(db, actorUserId, node.mapId, "write");
  await db.node.delete({ where: { id: nodeId } });
}
