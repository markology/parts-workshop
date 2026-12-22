import type { PrismaClient } from "@prisma/client";
import * as parts from "@/lib/dal/parts";
import * as userKeys from "@/lib/dal/userKeys";
import { DalAuthorizationError } from "@/lib/dal/errors";
import type { EncryptedPartsBankWrite } from "./types";

export class PartsBankPayloadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PartsBankPayloadError";
  }
}

const PLAINTEXT_FIELDS = [
  "name",
  "label",
  "title",
  "image",
  "partType",
  "customPartType",
  "age",
  "gender",
  "scratchpad",
  "needs",
  "fears",
  "insights",
  "impressions",
  "Emotions",
  "Thoughts",
  "Sensations",
  "Behaviors",
  "Others",
  "customImpressionBuckets",
] as const;

export function assertEncryptedBankWrite(
  body: unknown
): EncryptedPartsBankWrite {
  if (!body || typeof body !== "object") {
    throw new PartsBankPayloadError("Encrypted Parts Bank payload required");
  }
  const value = body as Record<string, unknown>;
  for (const field of PLAINTEXT_FIELDS) {
    if (field in value && value[field] != null && value[field] !== "") {
      throw new PartsBankPayloadError(
        "Parts Bank routes only accept ciphertext for sensitive fields"
      );
    }
  }
  if (
    typeof value.ciphertext !== "string" ||
    typeof value.iv !== "string" ||
    !value.ciphertext ||
    !value.iv
  ) {
    throw new PartsBankPayloadError("ciphertext and iv are required");
  }
  return {
    ciphertext: value.ciphertext,
    iv: value.iv,
    keyVersion: typeof value.keyVersion === "number" ? value.keyVersion : 1,
    schemaVersion:
      typeof value.schemaVersion === "number" ? value.schemaVersion : 1,
  };
}

export async function listEncryptedBank(
  db: PrismaClient,
  actorUserId: string
) {
  const [record, bankParts] = await Promise.all([
    userKeys.getUserKey(db, actorUserId, actorUserId),
    parts.listBankParts(db, actorUserId, actorUserId),
  ]);

  return {
    wrappedPartsBankKey: record?.wrappedPartsBankKey ?? null,
    parts: bankParts
      .filter((part) => part.ciphertext && part.iv)
      .map((part) => ({
        id: part.id,
        ciphertext: part.ciphertext as string,
        iv: part.iv as string,
        keyVersion: part.keyVersion ?? 1,
        schemaVersion: part.schemaVersion,
        appearanceCount: part.appearanceCount,
        mapIds: part.mapIds,
        updatedAt: part.updatedAt.toISOString(),
      })),
  };
}

export async function createEncryptedBankPart(
  db: PrismaClient,
  actorUserId: string,
  body: unknown
) {
  const payload = assertEncryptedBankWrite(body);
  const created = await parts.createBankPart(
    db,
    actorUserId,
    actorUserId,
    payload
  );
  return {
    id: created.id,
    ciphertext: created.ciphertext,
    iv: created.iv,
    keyVersion: created.keyVersion,
    schemaVersion: created.schemaVersion,
  };
}

export async function getEncryptedBankPart(
  db: PrismaClient,
  actorUserId: string,
  partId: string
) {
  const part = await parts.getBankPart(db, actorUserId, partId);
  return {
    id: part.id,
    ciphertext: part.ciphertext,
    iv: part.iv,
    keyVersion: part.keyVersion,
    schemaVersion: part.schemaVersion,
  };
}

export async function updateEncryptedBankPart(
  db: PrismaClient,
  actorUserId: string,
  partId: string,
  body: unknown
) {
  const payload = assertEncryptedBankWrite(body);
  const updated = await parts.updateBankPart(db, actorUserId, partId, payload);
  return {
    id: updated.id,
    ciphertext: updated.ciphertext,
    iv: updated.iv,
    keyVersion: updated.keyVersion,
    schemaVersion: updated.schemaVersion,
  };
}

export async function deleteEncryptedBankPart(
  db: PrismaClient,
  actorUserId: string,
  partId: string
) {
  await parts.deleteBankPart(db, actorUserId, partId);
}

export { DalAuthorizationError };
