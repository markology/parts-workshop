import type { Asset, AssetKind, PrismaClient } from "@prisma/client";
import { assertMapAccess, assertOwner } from "./access";
import { DalNotFoundError } from "./errors";

export type AssetCreateInput = {
  kind: AssetKind;
  storageKey: string;
  mimeType: string;
  wrappedFileKey: string;
  iv: string;
  mapId?: string | null;
  keyVersion?: number;
};

export type AssetUpdateInput = Partial<
  Omit<AssetCreateInput, "kind"> & { kind?: AssetKind }
>;

async function assertAssetAccess(
  db: PrismaClient,
  actorUserId: string,
  asset: Pick<Asset, "userId" | "mapId">,
  mode: "read" | "write"
): Promise<void> {
  if (asset.mapId) {
    await assertMapAccess(db, actorUserId, asset.mapId, mode);
    return;
  }
  assertOwner(actorUserId, asset.userId, "Cannot access another user's asset");
}

export async function listAssetsForUser(
  db: PrismaClient,
  actorUserId: string,
  userId: string
): Promise<Asset[]> {
  assertOwner(actorUserId, userId, "Cannot list another user's assets");
  return db.asset.findMany({
    where: { userId },
    orderBy: { updatedAt: "desc" },
  });
}

export async function getAsset(
  db: PrismaClient,
  actorUserId: string,
  assetId: string
): Promise<Asset> {
  const asset = await db.asset.findUnique({ where: { id: assetId } });
  if (!asset) {
    throw new DalNotFoundError("Asset not found");
  }
  await assertAssetAccess(db, actorUserId, asset, "read");
  return asset;
}

export async function createAsset(
  db: PrismaClient,
  actorUserId: string,
  userId: string,
  data: AssetCreateInput
): Promise<Asset> {
  if (data.mapId) {
    const { mapOwnerId } = await assertMapAccess(
      db,
      actorUserId,
      data.mapId,
      "write"
    );
    userId = mapOwnerId;
  } else {
    assertOwner(actorUserId, userId, "Cannot create an asset for another user");
  }

  return db.asset.create({
    data: {
      userId,
      kind: data.kind,
      storageKey: data.storageKey,
      mimeType: data.mimeType,
      wrappedFileKey: data.wrappedFileKey,
      iv: data.iv,
      mapId: data.mapId ?? null,
      keyVersion: data.keyVersion ?? 1,
    },
  });
}

export async function updateAsset(
  db: PrismaClient,
  actorUserId: string,
  assetId: string,
  data: AssetUpdateInput
): Promise<Asset> {
  const asset = await db.asset.findUnique({ where: { id: assetId } });
  if (!asset) {
    throw new DalNotFoundError("Asset not found");
  }
  await assertAssetAccess(db, actorUserId, asset, "write");
  return db.asset.update({
    where: { id: assetId },
    data,
  });
}

export async function deleteAsset(
  db: PrismaClient,
  actorUserId: string,
  assetId: string
): Promise<void> {
  const asset = await db.asset.findUnique({ where: { id: assetId } });
  if (!asset) {
    throw new DalNotFoundError("Asset not found");
  }
  await assertAssetAccess(db, actorUserId, asset, "write");
  await db.asset.delete({ where: { id: assetId } });
}
