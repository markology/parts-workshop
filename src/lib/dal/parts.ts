import type { Part, Prisma, PrismaClient } from "@prisma/client";
import { assertOwner } from "./access";
import { DalNotFoundError } from "./errors";

export type PartCreateInput = {
  id?: string;
  title: string;
  name: string;
  partType: string;
  image?: string | null;
  customPartType?: string | null;
  age?: number | null;
  gender?: string | null;
  scratchpad?: string | null;
  needs?: string[];
  fears?: string[];
  customImpressionBuckets?: Prisma.InputJsonValue;
  ciphertext?: string | null;
  iv?: string | null;
  keyVersion?: number | null;
  schemaVersion?: number;
};

export type PartUpdateInput = Partial<PartCreateInput>;

async function requireOwnedPart(
  db: PrismaClient,
  actorUserId: string,
  partId: string
): Promise<Part> {
  const part = await db.part.findUnique({ where: { id: partId } });
  if (!part) {
    throw new DalNotFoundError("Part not found");
  }
  assertOwner(actorUserId, part.userId, "Cannot access another user's part");
  return part;
}

export async function listParts(
  db: PrismaClient,
  actorUserId: string,
  userId: string
): Promise<Part[]> {
  assertOwner(actorUserId, userId, "Cannot list another user's parts");
  return db.part.findMany({
    where: { userId },
    orderBy: { updatedAt: "desc" },
  });
}

export async function getPart(
  db: PrismaClient,
  actorUserId: string,
  partId: string
): Promise<Part> {
  return requireOwnedPart(db, actorUserId, partId);
}

export async function createPart(
  db: PrismaClient,
  actorUserId: string,
  userId: string,
  data: PartCreateInput
): Promise<Part> {
  assertOwner(actorUserId, userId, "Cannot create a part for another user");

  return db.part.create({
    data: {
      ...(data.id ? { id: data.id } : {}),
      userId,
      title: data.title,
      name: data.name,
      partType: data.partType,
      image: data.image ?? null,
      customPartType: data.customPartType ?? null,
      age: data.age ?? null,
      gender: data.gender ?? null,
      scratchpad: data.scratchpad ?? null,
      needs: data.needs ?? [],
      fears: data.fears ?? [],
      customImpressionBuckets: data.customImpressionBuckets,
      ciphertext: data.ciphertext ?? null,
      iv: data.iv ?? null,
      keyVersion: data.keyVersion ?? null,
      schemaVersion: data.schemaVersion ?? 1,
    },
  });
}

export async function updatePart(
  db: PrismaClient,
  actorUserId: string,
  partId: string,
  data: PartUpdateInput
): Promise<Part> {
  await requireOwnedPart(db, actorUserId, partId);
  return db.part.update({
    where: { id: partId },
    data,
  });
}

export async function deletePart(
  db: PrismaClient,
  actorUserId: string,
  partId: string
): Promise<void> {
  await requireOwnedPart(db, actorUserId, partId);
  await db.part.delete({ where: { id: partId } });
}
