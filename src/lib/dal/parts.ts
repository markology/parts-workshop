import type {
  Part,
  PartBankStatus,
  PartScope,
  Prisma,
  PrismaClient,
} from "@prisma/client";
import {
  PartBankStatus as PartBankStatusEnum,
  PartScope as PartScopeEnum,
} from "@prisma/client";
import { assertOwner } from "./access";
import { DalAuthorizationError, DalNotFoundError } from "./errors";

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

const BANK_PLAINTEXT_WIPE = {
  title: "",
  name: "",
  image: null,
  partType: "custom",
  customPartType: null,
  age: null,
  gender: null,
  scratchpad: null,
  needs: [] as string[],
  fears: [] as string[],
  customImpressionBuckets: {},
};

export type BankPartCiphertextInput = {
  id?: string;
  ciphertext: string;
  iv: string;
  keyVersion?: number | null;
  schemaVersion?: number;
  bankStatus?: PartBankStatus;
  fadedAt?: Date | null;
};

export type BankPartRecord = {
  id: string;
  ciphertext: string | null;
  iv: string | null;
  keyVersion: number | null;
  schemaVersion: number;
  bankStatus: PartBankStatus;
  fadedAt: Date | null;
  updatedAt: Date;
  appearanceCount: number;
  mapIds: string[];
};

async function requireOwnedBankPart(
  db: PrismaClient,
  actorUserId: string,
  partId: string
): Promise<Part> {
  const part = await requireOwnedPart(db, actorUserId, partId);
  if (part.scope !== PartScopeEnum.BANK) {
    throw new DalNotFoundError("Parts Bank entry not found");
  }
  return part;
}

export async function listBankParts(
  db: PrismaClient,
  actorUserId: string,
  userId: string
): Promise<BankPartRecord[]> {
  assertOwner(actorUserId, userId, "Cannot list another user's parts");

  const rows = await db.part.findMany({
    where: {
      userId,
      scope: PartScopeEnum.BANK,
      ciphertext: { not: null },
      iv: { not: null },
    },
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      ciphertext: true,
      iv: true,
      keyVersion: true,
      schemaVersion: true,
      bankStatus: true,
      fadedAt: true,
      updatedAt: true,
    },
  });

  const ids = rows.map((row) => row.id);
  const appearances =
    ids.length === 0
      ? []
      : await db.node.findMany({
          where: { userId, bankPartId: { in: ids } },
          select: { bankPartId: true, mapId: true },
        });

  const mapsByPart = new Map<string, Set<string>>();
  for (const node of appearances) {
    if (!node.bankPartId) continue;
    const set = mapsByPart.get(node.bankPartId) ?? new Set<string>();
    set.add(node.mapId);
    mapsByPart.set(node.bankPartId, set);
  }

  return rows.map((row) => {
    const mapIds = [...(mapsByPart.get(row.id) ?? [])];
    return {
      ...row,
      appearanceCount: mapIds.length,
      mapIds,
    };
  });
}

export async function getBankPart(
  db: PrismaClient,
  actorUserId: string,
  partId: string
): Promise<Part> {
  return requireOwnedBankPart(db, actorUserId, partId);
}

export async function createBankPart(
  db: PrismaClient,
  actorUserId: string,
  userId: string,
  data: BankPartCiphertextInput
): Promise<Part> {
  assertOwner(actorUserId, userId, "Cannot create a part for another user");
  if (!data.ciphertext || !data.iv) {
    throw new DalAuthorizationError("Encrypted Parts Bank payload required");
  }

  return db.part.create({
    data: {
      ...(data.id ? { id: data.id } : {}),
      userId,
      scope: PartScopeEnum.BANK,
      ...BANK_PLAINTEXT_WIPE,
      ciphertext: data.ciphertext,
      iv: data.iv,
      keyVersion: data.keyVersion ?? 1,
      schemaVersion: data.schemaVersion ?? 1,
      bankStatus: data.bankStatus ?? PartBankStatusEnum.ACTIVE,
      fadedAt: data.fadedAt ?? null,
    },
  });
}

export async function updateBankPart(
  db: PrismaClient,
  actorUserId: string,
  partId: string,
  data: BankPartCiphertextInput
): Promise<Part> {
  await requireOwnedBankPart(db, actorUserId, partId);
  if (!data.ciphertext || !data.iv) {
    throw new DalAuthorizationError("Encrypted Parts Bank payload required");
  }

  return db.part.update({
    where: { id: partId },
    data: {
      ...BANK_PLAINTEXT_WIPE,
      ciphertext: data.ciphertext,
      iv: data.iv,
      keyVersion: data.keyVersion ?? 1,
      schemaVersion: data.schemaVersion ?? 1,
      ...(data.bankStatus ? { bankStatus: data.bankStatus } : {}),
      ...(data.fadedAt !== undefined ? { fadedAt: data.fadedAt } : {}),
    },
  });
}

export async function deleteBankPart(
  db: PrismaClient,
  actorUserId: string,
  partId: string
): Promise<void> {
  await requireOwnedBankPart(db, actorUserId, partId);
  await db.part.delete({ where: { id: partId } });
}

export async function listOwnedBankPartIds(
  db: PrismaClient,
  userId: string,
  partIds: string[]
): Promise<Set<string>> {
  if (partIds.length === 0) return new Set();
  const rows = await db.part.findMany({
    where: {
      userId,
      scope: PartScopeEnum.BANK,
      id: { in: partIds },
    },
    select: { id: true },
  });
  return new Set(rows.map((row) => row.id));
}

export type { PartScope };
