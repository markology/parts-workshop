import type { Prisma, PrismaClient } from "@prisma/client";
import { assertMapAccess } from "@/lib/dal/access";
import * as maps from "@/lib/dal/maps";
import * as nodes from "@/lib/dal/nodes";
import * as edges from "@/lib/dal/edges";
import { DalAuthorizationError, DalNotFoundError } from "@/lib/dal/errors";
import { canvasIdFromDbNodeId, dbEdgeId, dbNodeId, dbPartId } from "./ids";
import { listOwnedBankPartIds } from "@/lib/dal/parts";
import { asCanvasArray, normalizeCanvasSnapshot } from "./legacy";
import {
  ENCRYPTED_PLACEHOLDER,
  type CanvasSnapshot,
  type EncryptedCanvasRead,
  type EncryptedCanvasWrite,
} from "./types";
import { isEncryptedPayload } from "./payloads";

export class CanvasPayloadValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CanvasPayloadValidationError";
  }
}

export class StaleCanvasSaveError extends Error {
  readonly currentSaveSeq: number;

  constructor(currentSaveSeq = 0) {
    super("A newer map save already landed");
    this.name = "StaleCanvasSaveError";
    this.currentSaveSeq = currentSaveSeq;
  }
}

const MAX_SAVE_SEQ = 2147483647;
const MAX_EXPECTED_SAVE_SEQS = 32;

function isPositiveSaveSeq(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= MAX_SAVE_SEQ
  );
}

function isExpectedSaveSeq(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= MAX_SAVE_SEQ
  );
}

function readSaveGuard(
  payload: EncryptedCanvasWrite
): { saveSeq: number; expectedSaveSeqs: number[] } | null {
  if (payload.saveSeq === undefined && payload.expectedSaveSeqs === undefined) {
    return null;
  }
  if (!isPositiveSaveSeq(payload.saveSeq)) {
    throw new CanvasPayloadValidationError(
      "saveSeq must be a positive 32-bit integer"
    );
  }
  const expected = payload.expectedSaveSeqs;
  if (
    !Array.isArray(expected) ||
    expected.length < 1 ||
    expected.length > MAX_EXPECTED_SAVE_SEQS ||
    expected.some((value) => !isExpectedSaveSeq(value))
  ) {
    throw new CanvasPayloadValidationError(
      "expectedSaveSeqs must be a non-empty list of at most 32 integers"
    );
  }
  return { saveSeq: payload.saveSeq, expectedSaveSeqs: expected };
}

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
    saveSeq: map.saveSeq,
    createdAt: map.createdAt,
    updatedAt: map.updatedAt,
    isSample: map.isSample,
    nodes: mapNodes.map((node) => ({
      id: node.id,
      kind: node.kind,
      partId: node.partId,
      bankPartId: node.bankPartId,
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
    throw new CanvasPayloadValidationError("wrappedMapKey is required");
  }
  if (!isEncryptedPayload(payload.map)) {
    throw new CanvasPayloadValidationError("Map payload must be encrypted");
  }
  if (!Array.isArray(payload.nodes) || !Array.isArray(payload.edges)) {
    throw new CanvasPayloadValidationError("nodes and edges must be arrays");
  }
  for (const node of payload.nodes) {
    if (!node.canvasId || !isEncryptedPayload(node)) {
      throw new CanvasPayloadValidationError(
        "Each node must include canvasId and ciphertext"
      );
    }
  }
  for (const edge of payload.edges) {
    if (
      !edge.canvasId ||
      !edge.sourceCanvasId ||
      !edge.targetCanvasId ||
      !isEncryptedPayload(edge)
    ) {
      throw new CanvasPayloadValidationError(
        "Each edge must include canvas ids and ciphertext"
      );
    }
  }
  for (const part of payload.parts ?? []) {
    if (!part.canvasId || !isEncryptedPayload(part)) {
      throw new CanvasPayloadValidationError(
        "Each part must include canvasId and ciphertext"
      );
    }
  }
}

const ENCRYPTED_PART_PLAINTEXT_WIPE = {
  title: ENCRYPTED_PLACEHOLDER,
  name: ENCRYPTED_PLACEHOLDER,
  image: null,
  customPartType: null,
  age: null,
  gender: null,
  scratchpad: null,
  needs: [] as string[],
  fears: [] as string[],
  customImpressionBuckets: {},
};

function encryptedPartWriteData(part: EncryptedCanvasWrite["parts"][number]) {
  return {
    ...ENCRYPTED_PART_PLAINTEXT_WIPE,
    partType: "custom",
    ciphertext: part.ciphertext,
    iv: part.iv,
    keyVersion: part.keyVersion,
    schemaVersion: part.schemaVersion,
  };
}

export async function persistEncryptedCanvas(
  db: PrismaClient,
  actorUserId: string,
  mapId: string,
  payload: EncryptedCanvasWrite
): Promise<{ id: string }> {
  assertEncryptedWrite(payload);
  const { mapOwnerId } = await assertMapAccess(db, actorUserId, mapId, "write");

  const canvasNodeIds = new Set(payload.nodes.map((node) => node.canvasId));
  for (const edge of payload.edges) {
    if (
      !canvasNodeIds.has(edge.sourceCanvasId) ||
      !canvasNodeIds.has(edge.targetCanvasId)
    ) {
      throw new CanvasPayloadValidationError(
        "Edge references a missing canvas node"
      );
    }
  }

  await db.$transaction(async (tx) => {
    const guard = readSaveGuard(payload);
    if (guard) {
      const claimed = await tx.map.updateMany({
        where: {
          id: mapId,
          userId: mapOwnerId,
          saveSeq: { in: guard.expectedSaveSeqs },
        },
        data: { saveSeq: guard.saveSeq },
      });
      if (claimed.count !== 1) {
        const current = await tx.map.findUnique({
          where: { id: mapId },
          select: { saveSeq: true },
        });
        throw new StaleCanvasSaveError(current?.saveSeq ?? 0);
      }
    }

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

    const parts = payload.parts ?? [];
    if (parts.length > 0) {
      const scopedPartIds = parts.map((part) => dbPartId(mapId, part.canvasId));
      const legacyCanvasIds = parts.map((part) => part.canvasId);
      const existingParts = await tx.part.findMany({
        where: { id: { in: [...scopedPartIds, ...legacyCanvasIds] } },
        select: { id: true, userId: true },
      });
      const existingById = new Map(
        existingParts.map((part) => [part.id, part])
      );

      const partsToCreate: Array<
        ReturnType<typeof encryptedPartWriteData> & {
          id: string;
          userId: string;
        }
      > = [];
      const partUpdates: Array<Promise<unknown>> = [];

      for (const part of parts) {
        const partId = dbPartId(mapId, part.canvasId);
        const existing = existingById.get(partId);
        if (existing && existing.userId !== mapOwnerId) {
          throw new DalAuthorizationError("Cannot write another user's part");
        }
        const data = encryptedPartWriteData(part);
        if (existing) {
          partUpdates.push(tx.part.update({ where: { id: partId }, data }));
        } else {
          partsToCreate.push({
            id: partId,
            userId: mapOwnerId,
            ...data,
          });
        }

        // Pre-PR-7 seed maps stored plaintext Part rows keyed by canvas id.
        const legacyPart = existingById.get(part.canvasId);
        if (legacyPart && legacyPart.userId === mapOwnerId) {
          partUpdates.push(
            tx.part.update({
              where: { id: part.canvasId },
              data: ENCRYPTED_PART_PLAINTEXT_WIPE,
            })
          );
        }
      }

      if (partsToCreate.length > 0) {
        await tx.part.createMany({ data: partsToCreate });
      }
      if (partUpdates.length > 0) {
        await Promise.all(partUpdates);
      }
    }

    if (payload.nodes.length > 0) {
      const requestedBankIds = [
        ...new Set(
          payload.nodes
            .map((node) => node.bankPartId)
            .filter((id): id is string => Boolean(id))
        ),
      ];
      const ownedBankIds = await listOwnedBankPartIds(
        tx as unknown as PrismaClient,
        mapOwnerId,
        requestedBankIds
      );

      await tx.node.createMany({
        data: payload.nodes.map((node) => ({
          id: dbNodeId(mapId, node.canvasId),
          mapId,
          userId: mapOwnerId,
          kind: node.kind,
          partId: node.partCanvasId
            ? dbPartId(mapId, node.partCanvasId)
            : null,
          bankPartId:
            node.bankPartId && ownedBankIds.has(node.bankPartId)
              ? node.bankPartId
              : null,
          ciphertext: node.ciphertext,
          iv: node.iv,
          keyVersion: node.keyVersion,
          schemaVersion: node.schemaVersion,
        })),
      });
    }

    if (payload.edges.length > 0) {
      await tx.edge.createMany({
        data: payload.edges.map((edge) => ({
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
        })),
      });
    }
  });

  return { id: mapId };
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

  await persistEncryptedCanvas(db, actorUserId, created.id, payload);
  return loadEncryptedCanvas(db, actorUserId, created.id);
}

export async function deleteEncryptedMap(
  db: PrismaClient,
  actorUserId: string,
  mapId: string
): Promise<void> {
  await db.$transaction(async (tx) => {
    const map = await tx.map.findUnique({
      where: { id: mapId },
      select: { userId: true },
    });
    if (!map) {
      throw new DalNotFoundError("Map not found");
    }
    if (map.userId !== actorUserId) {
      throw new DalAuthorizationError("Only the map owner can delete it");
    }

    const thisMapNodes = await tx.node.findMany({
      where: { mapId },
      select: { id: true },
    });
    const thisCanvasIds = thisMapNodes.map((node) =>
      canvasIdFromDbNodeId(mapId, node.id)
    );

    const otherMaps = await tx.map.findMany({
      where: { userId: actorUserId, id: { not: mapId } },
      select: { id: true },
    });
    const otherMapIds = otherMaps.map((other) => other.id);
    const otherNodes =
      otherMapIds.length === 0
        ? []
        : await tx.node.findMany({
            where: { mapId: { in: otherMapIds } },
            select: { id: true, mapId: true },
          });
    const otherCanvasIds = new Set(
      otherNodes.map((node) => canvasIdFromDbNodeId(node.mapId, node.id))
    );
    const exclusiveCanvasIds = thisCanvasIds.filter(
      (canvasId) => !otherCanvasIds.has(canvasId)
    );

    await tx.journalEntry.deleteMany({
      where: {
        userId: actorUserId,
        nodeId: { not: null },
        OR: [
          { mapId },
          ...(exclusiveCanvasIds.length > 0
            ? [{ mapId: null, nodeId: { in: exclusiveCanvasIds } }]
            : []),
        ],
      },
    });

    await tx.map.delete({ where: { id: mapId } });
  });
}

export { DalAuthorizationError, DalNotFoundError };
