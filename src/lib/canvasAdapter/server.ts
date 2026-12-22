import type { Prisma, PrismaClient } from "@prisma/client";
import { assertMapAccess } from "@/lib/dal/access";
import * as maps from "@/lib/dal/maps";
import * as nodes from "@/lib/dal/nodes";
import * as edges from "@/lib/dal/edges";
import { DalAuthorizationError, DalNotFoundError } from "@/lib/dal/errors";
import { dbEdgeId, dbNodeId, dbPartId } from "./ids";
import { asCanvasArray, normalizeCanvasSnapshot } from "./legacy";
import {
  ENCRYPTED_PLACEHOLDER,
  type CanvasSnapshot,
  type EncryptedCanvasRead,
  type EncryptedCanvasWrite,
} from "./types";
import { isEncryptedPayload } from "./payloads";

function asSnapshotFromLegacy(map: {
  title: string;
  nodes: Prisma.JsonValue;
  edges: Prisma.JsonValue;
  sidebarImpressions: Prisma.JsonValue;
}): CanvasSnapshot {
  return normalizeCanvasSnapshot({
    title: map.title,
    nodes: map.nodes as CanvasSnapshot["nodes"],
    edges: map.edges as CanvasSnapshot["edges"],
    sidebarImpressions: map.sidebarImpressions ?? {},
  });
}

function hasLegacyPlaintext(map: {
  ciphertext: string | null;
  title: string;
  nodes: Prisma.JsonValue;
}): boolean {
  if (map.ciphertext) return false;
  const nodes = asCanvasArray(map.nodes);
  return Boolean(map.title) || nodes.length > 0;
}

export async function loadEncryptedCanvas(
  db: PrismaClient,
  actorUserId: string,
  mapId: string
): Promise<EncryptedCanvasRead> {
  const map = await maps.getMap(db, actorUserId, mapId);
  const [mapNodes, mapEdges] = await Promise.all([
    nodes.listNodesForMap(db, actorUserId, mapId),
    edges.listEdgesForMap(db, actorUserId, mapId),
  ]);

  const partIds = [
    ...new Set(
      mapNodes
        .map((node) => node.partId)
        .filter((id): id is string => Boolean(id))
    ),
  ];

  const partRows =
    partIds.length === 0
      ? []
      : await db.part.findMany({
          where: { id: { in: partIds }, userId: map.userId },
          select: {
            id: true,
            ciphertext: true,
            iv: true,
            keyVersion: true,
            schemaVersion: true,
          },
        });

  const encrypted: EncryptedCanvasRead = {
    id: map.id,
    wrappedMapKey: map.wrappedMapKey,
    ciphertext: map.ciphertext,
    iv: map.iv,
    keyVersion: map.keyVersion,
    schemaVersion: map.schemaVersion,
    createdAt: map.createdAt,
    updatedAt: map.updatedAt,
    isSample: map.isSample,
    nodes: mapNodes.map((node) => ({
      id: node.id,
      kind: node.kind,
      partId: node.partId,
      ciphertext: node.ciphertext,
      iv: node.iv,
      keyVersion: node.keyVersion,
      schemaVersion: node.schemaVersion,
    })),
    edges: mapEdges.map((edge) => ({
      id: edge.id,
      sourceNodeId: edge.sourceNodeId,
      targetNodeId: edge.targetNodeId,
      sourceHandle: edge.sourceHandle,
      targetHandle: edge.targetHandle,
      ciphertext: edge.ciphertext,
      iv: edge.iv,
      keyVersion: edge.keyVersion,
      schemaVersion: edge.schemaVersion,
    })),
    parts: partRows,
  };

  if (hasLegacyPlaintext(map) && map.userId === actorUserId) {
    encrypted.legacyPlaintext = asSnapshotFromLegacy(map);
  }

  return encrypted;
}

export async function listEncryptedMaps(
  db: PrismaClient,
  actorUserId: string
): Promise<EncryptedCanvasRead[]> {
  const owned = await maps.listMaps(db, actorUserId, actorUserId);
  return Promise.all(
    owned.map((map) => loadEncryptedCanvas(db, actorUserId, map.id))
  );
}

function assertEncryptedWrite(payload: EncryptedCanvasWrite): void {
  if (!payload.wrappedMapKey || typeof payload.wrappedMapKey !== "string") {
    throw new Error("wrappedMapKey is required");
  }
  if (!isEncryptedPayload(payload.map)) {
    throw new Error("Map payload must be encrypted");
  }
  if (!Array.isArray(payload.nodes) || !Array.isArray(payload.edges)) {
    throw new Error("nodes and edges must be arrays");
  }
  for (const node of payload.nodes) {
    if (!node.canvasId || !isEncryptedPayload(node)) {
      throw new Error("Each node must include canvasId and ciphertext");
    }
  }
  for (const edge of payload.edges) {
    if (
      !edge.canvasId ||
      !edge.sourceCanvasId ||
      !edge.targetCanvasId ||
      !isEncryptedPayload(edge)
    ) {
      throw new Error("Each edge must include canvas ids and ciphertext");
    }
  }
  for (const part of payload.parts ?? []) {
    if (!part.canvasId || !isEncryptedPayload(part)) {
      throw new Error("Each part must include canvasId and ciphertext");
    }
  }
}

export async function persistEncryptedCanvas(
  db: PrismaClient,
  actorUserId: string,
  mapId: string,
  payload: EncryptedCanvasWrite
): Promise<EncryptedCanvasRead> {
  assertEncryptedWrite(payload);
  const { mapOwnerId } = await assertMapAccess(db, actorUserId, mapId, "write");

  const canvasNodeIds = new Set(payload.nodes.map((node) => node.canvasId));
  for (const edge of payload.edges) {
    if (
      !canvasNodeIds.has(edge.sourceCanvasId) ||
      !canvasNodeIds.has(edge.targetCanvasId)
    ) {
      throw new Error("Edge references a missing canvas node");
    }
  }

  await db.$transaction(async (tx) => {
    await tx.edge.deleteMany({ where: { mapId } });
    await tx.node.deleteMany({ where: { mapId } });

    await tx.map.update({
      where: { id: mapId },
      data: {
        title: ENCRYPTED_PLACEHOLDER,
        nodes: [],
        edges: [],
        sidebarImpressions: {},
        wrappedMapKey: payload.wrappedMapKey,
        ciphertext: payload.map.ciphertext,
        iv: payload.map.iv,
        keyVersion: payload.map.keyVersion,
        schemaVersion: payload.map.schemaVersion,
      },
    });

    for (const part of payload.parts ?? []) {
      const partId = dbPartId(mapId, part.canvasId);
      const existing = await tx.part.findUnique({ where: { id: partId } });
      if (existing && existing.userId !== mapOwnerId) {
        throw new DalAuthorizationError("Cannot write another user's part");
      }
      const data = {
        title: ENCRYPTED_PLACEHOLDER,
        name: ENCRYPTED_PLACEHOLDER,
        partType: "custom",
        image: null,
        customPartType: null,
        age: null,
        gender: null,
        scratchpad: null,
        needs: [] as string[],
        fears: [] as string[],
        customImpressionBuckets: {},
        ciphertext: part.ciphertext,
        iv: part.iv,
        keyVersion: part.keyVersion,
        schemaVersion: part.schemaVersion,
      };
      if (existing) {
        await tx.part.update({ where: { id: partId }, data });
      } else {
        await tx.part.create({
          data: {
            id: partId,
            userId: mapOwnerId,
            ...data,
          },
        });
      }

      // Pre-PR-7 seed maps stored plaintext Part rows keyed by canvas id.
      const legacyPart = await tx.part.findUnique({
        where: { id: part.canvasId },
      });
      if (legacyPart && legacyPart.userId === mapOwnerId) {
        await tx.part.update({
          where: { id: part.canvasId },
          data: {
            title: ENCRYPTED_PLACEHOLDER,
            name: ENCRYPTED_PLACEHOLDER,
            image: null,
            customPartType: null,
            age: null,
            gender: null,
            scratchpad: null,
            needs: [],
            fears: [],
            customImpressionBuckets: {},
          },
        });
      }
    }

    for (const node of payload.nodes) {
      await tx.node.create({
        data: {
          id: dbNodeId(mapId, node.canvasId),
          mapId,
          userId: mapOwnerId,
          kind: node.kind,
          partId: node.partCanvasId
            ? dbPartId(mapId, node.partCanvasId)
            : null,
          ciphertext: node.ciphertext,
          iv: node.iv,
          keyVersion: node.keyVersion,
          schemaVersion: node.schemaVersion,
        },
      });
    }

    for (const edge of payload.edges) {
      await tx.edge.create({
        data: {
          id: dbEdgeId(mapId, edge.canvasId),
          mapId,
          userId: mapOwnerId,
          sourceNodeId: dbNodeId(mapId, edge.sourceCanvasId),
          targetNodeId: dbNodeId(mapId, edge.targetCanvasId),
          sourceHandle: edge.sourceHandle ?? null,
          targetHandle: edge.targetHandle ?? null,
          ciphertext: edge.ciphertext,
          iv: edge.iv,
          keyVersion: edge.keyVersion,
          schemaVersion: edge.schemaVersion,
        },
      });
    }
  });

  return loadEncryptedCanvas(db, actorUserId, mapId);
}

export async function createEncryptedMap(
  db: PrismaClient,
  actorUserId: string,
  payload: EncryptedCanvasWrite
): Promise<EncryptedCanvasRead> {
  assertEncryptedWrite(payload);
  const created = await maps.createMap(db, actorUserId, actorUserId, {
    title: ENCRYPTED_PLACEHOLDER,
    nodes: [],
    edges: [],
    sidebarImpressions: {},
    wrappedMapKey: payload.wrappedMapKey,
    ciphertext: payload.map.ciphertext,
    iv: payload.map.iv,
    keyVersion: payload.map.keyVersion,
    schemaVersion: payload.map.schemaVersion,
  });

  return persistEncryptedCanvas(db, actorUserId, created.id, payload);
}

export async function deleteEncryptedMap(
  db: PrismaClient,
  actorUserId: string,
  mapId: string
): Promise<void> {
  await maps.deleteMap(db, actorUserId, mapId);
}

export { DalAuthorizationError, DalNotFoundError };
