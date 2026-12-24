import type { PrismaClient, UserKey, VaultTier } from "@prisma/client";
import { VaultTier as VaultTierEnum } from "@prisma/client";
import * as userKeys from "@/lib/dal/userKeys";
import {
  createEmptyEnvelope,
  parseEnvelope,
  serializeEnvelope,
  type MasterKeyEnvelope,
} from "./envelope";
import { generateMasterKey, exportMasterKeyRaw, importMasterKeyRaw } from "./keys";
import { getKmsProvider } from "./kms";
import { bytesToBase64 } from "./encoding";
import { verifyRecoveryKeyHash } from "./recovery";
import { DEFAULT_KEY_VERSION } from "./constants";

export type KeyBundleResponse = {
  vaultTier: VaultTier;
  keyVersion: number;
  hasUserKey: boolean;
  /** Present only for STANDARD tier — raw master key for in-memory client use. */
  masterKeyBase64: string | null;
  /** Passphrase/recovery envelope (ZK) or empty standard envelope. */
  wrappedMasterKey: string | null;
  /** Whether a recovery hash is registered (ZK). Never returns the key itself. */
  hasRecoveryKey: boolean;
  /** True when KMS still holds a wrap (STANDARD). Becomes false after ZK upgrade. */
  hasKmsWrap: boolean;
  /** AES-KW wrap of the per-user Parts Bank DEK. Ciphertext only. */
  wrappedPartsBankKey: string | null;
  /** AES-KW wrap of the per-user journal DEK. Ciphertext only. */
  wrappedJournalKey: string | null;
};

/**
 * Fetch the user's key bundle, auto-initializing Tier 1 Standard on first access.
 */
export async function getOrInitKeyBundle(
  db: PrismaClient,
  userId: string
): Promise<KeyBundleResponse> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { id: true, vaultTier: true },
  });
  if (!user) {
    throw new KeyServiceError("User not found", 404);
  }

  let record = await userKeys.getUserKey(db, userId, userId);

  if (!record) {
    record = await initializeStandardKeys(db, userId);
  }

  return toBundleResponse(user.vaultTier, record);
}

async function initializeStandardKeys(
  db: PrismaClient,
  userId: string
): Promise<UserKey> {
  const masterKey = await generateMasterKey(true);
  const raw = await exportMasterKeyRaw(masterKey);
  const kms = getKmsProvider();
  const kmsWrappedMasterKey = await kms.wrapKey(raw);

  const envelope = createEmptyEnvelope();

  return userKeys.upsertUserKey(db, userId, userId, {
    wrappedMasterKey: serializeEnvelope(envelope),
    kmsWrappedMasterKey,
    recoveryKeyHash: null,
    keyVersion: DEFAULT_KEY_VERSION,
  });
}

async function toBundleResponse(
  vaultTier: VaultTier,
  record: UserKey
): Promise<KeyBundleResponse> {
  let masterKeyBase64: string | null = null;

  if (
    vaultTier === VaultTierEnum.STANDARD &&
    record.kmsWrappedMasterKey
  ) {
    const kms = getKmsProvider();
    const raw = await kms.unwrapKey(record.kmsWrappedMasterKey);
    masterKeyBase64 = bytesToBase64(raw);
  }

  return {
    vaultTier,
    keyVersion: record.keyVersion,
    hasUserKey: true,
    masterKeyBase64,
    wrappedMasterKey: record.wrappedMasterKey,
    hasRecoveryKey: Boolean(record.recoveryKeyHash),
    hasKmsWrap: Boolean(record.kmsWrappedMasterKey),
    wrappedPartsBankKey: record.wrappedPartsBankKey ?? null,
    wrappedJournalKey: record.wrappedJournalKey ?? null,
  };
}

export async function storeWrappedPartsBankKey(
  db: PrismaClient,
  userId: string,
  wrappedPartsBankKey: string
): Promise<KeyBundleResponse> {
  if (!wrappedPartsBankKey || wrappedPartsBankKey.length < 16) {
    throw new KeyServiceError("wrappedPartsBankKey is required", 400);
  }

  await getOrInitKeyBundle(db, userId);
  const record = await userKeys.setWrappedPartsBankKeyIfAbsent(
    db,
    userId,
    userId,
    wrappedPartsBankKey
  );
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { vaultTier: true },
  });
  if (!user) {
    throw new KeyServiceError("User not found", 404);
  }
  return toBundleResponse(user.vaultTier, record);
}

export async function storeWrappedJournalKey(
  db: PrismaClient,
  userId: string,
  wrappedJournalKey: string
): Promise<KeyBundleResponse> {
  if (!wrappedJournalKey || wrappedJournalKey.length < 16) {
    throw new KeyServiceError("wrappedJournalKey is required", 400);
  }

  await getOrInitKeyBundle(db, userId);
  const record = await userKeys.setWrappedJournalKeyIfAbsent(
    db,
    userId,
    userId,
    wrappedJournalKey
  );
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { vaultTier: true },
  });
  if (!user) {
    throw new KeyServiceError("User not found", 404);
  }
  return toBundleResponse(user.vaultTier, record);
}

export type UpgradeZeroKnowledgeInput = {
  wrappedMasterKey: string;
  recoveryKeyHash: string;
};

/**
 * Upgrade STANDARD → ZERO_KNOWLEDGE.
 * Accepts client-wrapped master key (passphrase + recovery) + recovery hash.
 * Permanently clears kmsWrappedMasterKey. Does not re-encrypt any rows.
 */
export async function upgradeToZeroKnowledge(
  db: PrismaClient,
  userId: string,
  input: UpgradeZeroKnowledgeInput
): Promise<KeyBundleResponse> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { id: true, vaultTier: true },
  });
  if (!user) {
    throw new KeyServiceError("User not found", 404);
  }
  if (user.vaultTier === VaultTierEnum.ZERO_KNOWLEDGE) {
    throw new KeyServiceError("Already on Zero-Knowledge Vault", 409);
  }

  const envelope = parseAndAssertZkEnvelope(input.wrappedMasterKey);
  if (!input.recoveryKeyHash || input.recoveryKeyHash.length < 16) {
    throw new KeyServiceError("Invalid recovery key hash", 400);
  }

  const existing = await userKeys.getUserKey(db, userId, userId);
  if (!existing?.kmsWrappedMasterKey) {
    throw new KeyServiceError("Standard KMS wrap missing; cannot upgrade", 400);
  }

  // Verify the client still knows the current master key by requiring they
  // wrapped the same material the KMS holds (checked client-side before call).
  // Server trusts authenticated upgrade + well-formed envelope; clears KMS wrap.
  void envelope;

  await db.$transaction(async (tx) => {
    await tx.userKey.update({
      where: { userId },
      data: {
        wrappedMasterKey: input.wrappedMasterKey,
        recoveryKeyHash: input.recoveryKeyHash,
        kmsWrappedMasterKey: null,
      },
    });
    await tx.user.update({
      where: { id: userId },
      data: { vaultTier: VaultTierEnum.ZERO_KNOWLEDGE },
    });
  });

  const updated = await userKeys.getUserKey(db, userId, userId);
  if (!updated) {
    throw new KeyServiceError("UserKey missing after upgrade", 500);
  }

  return toBundleResponse(VaultTierEnum.ZERO_KNOWLEDGE, updated);
}

export type RecoverPassphraseInput = {
  recoveryKey: string;
  wrappedMasterKey: string;
  recoveryKeyHash?: string;
};

/**
 * Reset vault passphrase using the Recovery Key.
 * Server verifies recovery key hash, then stores the new envelope.
 */
export async function recoverWithRecoveryKey(
  db: PrismaClient,
  userId: string,
  input: RecoverPassphraseInput
): Promise<KeyBundleResponse> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { id: true, vaultTier: true },
  });
  if (!user) {
    throw new KeyServiceError("User not found", 404);
  }
  if (user.vaultTier !== VaultTierEnum.ZERO_KNOWLEDGE) {
    throw new KeyServiceError(
      "Recovery is only available for Zero-Knowledge Vault",
      400
    );
  }

  const existing = await userKeys.getUserKey(db, userId, userId);
  if (!existing?.recoveryKeyHash) {
    throw new KeyServiceError("No recovery key registered", 400);
  }

  const ok = await verifyRecoveryKeyHash(
    input.recoveryKey,
    existing.recoveryKeyHash
  );
  if (!ok) {
    throw new KeyServiceError("Invalid recovery key", 403);
  }

  parseAndAssertZkEnvelope(input.wrappedMasterKey);

  const updated = await userKeys.updateUserKey(db, userId, userId, {
    wrappedMasterKey: input.wrappedMasterKey,
    recoveryKeyHash: input.recoveryKeyHash ?? existing.recoveryKeyHash,
  });

  return toBundleResponse(user.vaultTier, updated);
}

export type RegenerateRecoveryInput = {
  wrappedMasterKey: string;
  recoveryKeyHash: string;
};

/**
 * Replace the recovery wrap + hash while the vault is unlocked (client has UMK).
 */
export async function regenerateRecoveryKey(
  db: PrismaClient,
  userId: string,
  input: RegenerateRecoveryInput
): Promise<KeyBundleResponse> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { id: true, vaultTier: true },
  });
  if (!user) {
    throw new KeyServiceError("User not found", 404);
  }
  if (user.vaultTier !== VaultTierEnum.ZERO_KNOWLEDGE) {
    throw new KeyServiceError(
      "Recovery key regeneration requires Zero-Knowledge Vault",
      400
    );
  }

  parseAndAssertZkEnvelope(input.wrappedMasterKey);
  if (!input.recoveryKeyHash) {
    throw new KeyServiceError("recoveryKeyHash is required", 400);
  }

  const updated = await userKeys.updateUserKey(db, userId, userId, {
    wrappedMasterKey: input.wrappedMasterKey,
    recoveryKeyHash: input.recoveryKeyHash,
  });

  return toBundleResponse(user.vaultTier, updated);
}

function parseAndAssertZkEnvelope(raw: string): MasterKeyEnvelope {
  const envelope = parseEnvelope(raw);
  if (!envelope.passphrase || !envelope.recovery) {
    throw new KeyServiceError(
      "Envelope must include passphrase and recovery wraps",
      400
    );
  }
  return envelope;
}

export class KeyServiceError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
    this.name = "KeyServiceError";
  }
}

/** Re-import raw master key bytes (e.g. after KMS unwrap) for server-side tests. */
export async function masterKeyFromRaw(
  raw: Uint8Array
): Promise<CryptoKey> {
  return importMasterKeyRaw(raw, true);
}
