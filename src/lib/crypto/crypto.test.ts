import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient, VaultTier } from "@prisma/client";
import {
  encryptPayload,
  decryptPayload,
  type EncryptedPayload,
} from "./payload";
import {
  generateMasterKey,
  generateMapDek,
  exportMasterKeyRaw,
  importMasterKeyRaw,
  wrapMapDek,
  unwrapMapDek,
} from "./keys";
import {
  wrapMasterKeyWithPassphrase,
  unwrapMasterKeyWithPassphrase,
} from "./passphrase";
import {
  generateRecoveryKey,
  hashRecoveryKey,
  wrapMasterKeyWithRecoveryKey,
  unwrapMasterKeyWithRecoveryKey,
  normalizeRecoveryKey,
} from "./recovery";
import { RECOVERY_KEY_PREFIX } from "./constants";
import {
  createZeroKnowledgeEnvelope,
  serializeEnvelope,
  parseEnvelope,
} from "./envelope";
import {
  clearKeys,
  setMasterKey,
  getMasterKey,
  setMapDek,
  getMapDek,
  getHeldMapDekCount,
} from "./keyHolder";
import {
  LocalEnvKmsProvider,
  resetKmsProviderForTests,
  resolveLocalKmsSecret,
  setKmsProviderForTests,
} from "./kms";
import {
  getOrInitKeyBundle,
  upgradeToZeroKnowledge,
  recoverWithRecoveryKey,
} from "./keyService";
import { bytesToBase64 } from "./encoding";
import { SCHEMA_VERSION } from "./constants";

// Fast PBKDF2 for unit tests (production uses 600_000).
const TEST_ITERATIONS = 1_000;

const db = new PrismaClient();
const CRYPTO_USER_EMAIL = "crypto-test@test.parts";

let cryptoUserId: string;

beforeAll(async () => {
  process.env.VAULT_KMS_KEY =
    process.env.VAULT_KMS_KEY ||
    Buffer.from("0123456789abcdef0123456789abcdef").toString("base64");
  resetKmsProviderForTests();
  setKmsProviderForTests(new LocalEnvKmsProvider(process.env.VAULT_KMS_KEY));

  await db.userKey.deleteMany({
    where: { user: { email: CRYPTO_USER_EMAIL } },
  });
  await db.user.deleteMany({ where: { email: CRYPTO_USER_EMAIL } });
  const user = await db.user.create({
    data: { email: CRYPTO_USER_EMAIL, name: "Crypto Test" },
  });
  cryptoUserId = user.id;
});

afterAll(async () => {
  await db.userKey.deleteMany({ where: { userId: cryptoUserId } });
  await db.user.deleteMany({ where: { id: cryptoUserId } });
  await db.$disconnect();
  resetKmsProviderForTests();
});

beforeEach(async () => {
  clearKeys();
  await db.userKey.deleteMany({ where: { userId: cryptoUserId } });
  await db.user.update({
    where: { id: cryptoUserId },
    data: { vaultTier: VaultTier.STANDARD },
  });
});

describe("encryptPayload / decryptPayload", () => {
  it("round-trips a v1 payload", async () => {
    const dek = await generateMapDek(true);
    const plaintext = {
      title: "Inner Critic",
      notes: ["guarded", "tired"],
      nested: { ok: true },
    };

    const payload = await encryptPayload(plaintext, dek);
    expect(payload.schemaVersion).toBe(SCHEMA_VERSION);
    expect(payload.keyVersion).toBe(1);
    expect(payload.ciphertext).toBeTruthy();
    expect(payload.iv).toBeTruthy();

    const decrypted = await decryptPayload<typeof plaintext>(payload, dek);
    expect(decrypted).toEqual(plaintext);
  });

  it("uses a fresh IV per write", async () => {
    const dek = await generateMapDek(true);
    const a = await encryptPayload({ n: 1 }, dek);
    const b = await encryptPayload({ n: 1 }, dek);
    expect(a.iv).not.toBe(b.iv);
    expect(a.ciphertext).not.toBe(b.ciphertext);
  });

  it("rejects tampered ciphertext", async () => {
    const dek = await generateMapDek(true);
    const payload = await encryptPayload({ secret: "parts" }, dek);
    const cipherBytes = Buffer.from(payload.ciphertext, "base64");
    cipherBytes[0] = cipherBytes[0]! ^ 0xff;
    const tampered: EncryptedPayload = {
      ...payload,
      ciphertext: bytesToBase64(cipherBytes),
    };

    await expect(decryptPayload(tampered, dek)).rejects.toThrow();
  });

  it("rejects corrupted IV", async () => {
    const dek = await generateMapDek(true);
    const payload = await encryptPayload({ secret: "parts" }, dek);
    const ivBytes = Buffer.from(payload.iv, "base64");
    ivBytes[0] = ivBytes[0]! ^ 0xff;
    const tampered: EncryptedPayload = {
      ...payload,
      iv: bytesToBase64(ivBytes),
    };

    await expect(decryptPayload(tampered, dek)).rejects.toThrow();
  });
});

describe("per-map DEK wrap / unwrap", () => {
  it("wraps and unwraps a DEK with the user master key", async () => {
    const master = await generateMasterKey(true);
    const dek = await generateMapDek(true);
    const wrapped = await wrapMapDek(dek, master);
    expect(wrapped).toBeTruthy();

    const restored = await unwrapMapDek(wrapped, master, true);
    const payload = await encryptPayload({ map: "A" }, dek);
    const roundTrip = await decryptPayload(payload, restored);
    expect(roundTrip).toEqual({ map: "A" });
  });
});

describe("passphrase + recovery wraps", () => {
  it("unlocks master key with passphrase", async () => {
    const master = await generateMasterKey(true);
    const wrap = await wrapMasterKeyWithPassphrase(
      master,
      "correct horse battery",
      TEST_ITERATIONS
    );
    const unlocked = await unwrapMasterKeyWithPassphrase(
      wrap,
      "correct horse battery",
      true
    );
    const a = await exportMasterKeyRaw(master);
    const b = await exportMasterKeyRaw(unlocked);
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true);
  });

  it("rejects wrong passphrase", async () => {
    const master = await generateMasterKey(true);
    const wrap = await wrapMasterKeyWithPassphrase(
      master,
      "right-pass",
      TEST_ITERATIONS
    );
    await expect(
      unwrapMasterKeyWithPassphrase(wrap, "wrong-pass", true)
    ).rejects.toThrow();
  });

  it("generates a formatted recovery key and unlocks with it", async () => {
    const recoveryKey = generateRecoveryKey();
    expect(recoveryKey.startsWith(`${RECOVERY_KEY_PREFIX}-`)).toBe(true);
    expect(normalizeRecoveryKey(recoveryKey).split("-")).toHaveLength(9);

    const master = await generateMasterKey(true);
    const wrap = await wrapMasterKeyWithRecoveryKey(
      master,
      recoveryKey,
      TEST_ITERATIONS
    );
    const unlocked = await unwrapMasterKeyWithRecoveryKey(
      wrap,
      recoveryKey.toLowerCase(),
      true
    );
    const a = await exportMasterKeyRaw(master);
    const b = await exportMasterKeyRaw(unlocked);
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true);
  });
});

describe("memory-only key holder", () => {
  it("holds keys in memory and clears them", async () => {
    const master = await generateMasterKey(true);
    const dek = await generateMapDek(true);
    setMasterKey(master);
    setMapDek("map-1", dek);
    expect(getMasterKey()).toBe(master);
    expect(getMapDek("map-1")).toBe(dek);
    expect(getHeldMapDekCount()).toBe(1);
    clearKeys();
    expect(getMasterKey()).toBeNull();
    expect(getMapDek("map-1")).toBeNull();
    expect(getHeldMapDekCount()).toBe(0);
  });
});

describe("local KMS", () => {
  it("wraps and unwraps master key material", async () => {
    const kms = new LocalEnvKmsProvider(process.env.VAULT_KMS_KEY!);
    const master = await generateMasterKey(true);
    const raw = await exportMasterKeyRaw(master);
    const wrapped = await kms.wrapKey(raw);
    const unwrapped = await kms.unwrapKey(wrapped);
    expect(Buffer.from(unwrapped).equals(Buffer.from(raw))).toBe(true);
  });

  it("falls back to NEXTAUTH_SECRET when VAULT_KMS_KEY is unset (local/dev)", () => {
    expect(
      resolveLocalKmsSecret(null, {
        nodeEnv: "development",
        nextAuthSecret: "local-dev-secret-change-me-not-for-production",
      })
    ).toBe("local-dev-secret-change-me-not-for-production");
    expect(
      resolveLocalKmsSecret("", {
        nodeEnv: "development",
        nextAuthSecret: "local-dev-secret-change-me-not-for-production",
      })
    ).toBe("local-dev-secret-change-me-not-for-production");
  });

  it("requires VAULT_KMS_KEY in production", () => {
    expect(() =>
      resolveLocalKmsSecret(null, { nodeEnv: "production" })
    ).toThrow(/VAULT_KMS_KEY/);
  });

  it("auto-inits Standard keys when VAULT_KMS_KEY is missing (Mark's existing .env)", async () => {
    const prevVault = process.env.VAULT_KMS_KEY;
    const prevAuth = process.env.NEXTAUTH_SECRET;
    delete process.env.VAULT_KMS_KEY;
    process.env.NEXTAUTH_SECRET =
      prevAuth || "local-dev-secret-change-me-not-for-production";
    resetKmsProviderForTests();

    try {
      await db.userKey.deleteMany({ where: { userId: cryptoUserId } });
      await db.user.update({
        where: { id: cryptoUserId },
        data: { vaultTier: VaultTier.STANDARD },
      });

      // Provider with empty VAULT_KMS_KEY must use NEXTAUTH_SECRET fallback
      setKmsProviderForTests(new LocalEnvKmsProvider(""));

      const bundle = await getOrInitKeyBundle(db, cryptoUserId);
      expect(bundle.vaultTier).toBe(VaultTier.STANDARD);
      expect(bundle.masterKeyBase64).toBeTruthy();
      expect(bundle.hasKmsWrap).toBe(true);

      // Round-trip: missing-key path must still unlock the same wrap
      resetKmsProviderForTests();
      setKmsProviderForTests(new LocalEnvKmsProvider(""));
      const again = await getOrInitKeyBundle(db, cryptoUserId);
      expect(again.masterKeyBase64).toBe(bundle.masterKeyBase64);
    } finally {
      if (prevVault === undefined) delete process.env.VAULT_KMS_KEY;
      else process.env.VAULT_KMS_KEY = prevVault;
      if (prevAuth === undefined) delete process.env.NEXTAUTH_SECRET;
      else process.env.NEXTAUTH_SECRET = prevAuth;
      resetKmsProviderForTests();
      setKmsProviderForTests(
        new LocalEnvKmsProvider(process.env.VAULT_KMS_KEY || undefined)
      );
    }
  });
});

describe("Standard → Zero-Knowledge upgrade (no re-encryption)", () => {
  it("clears kmsWrappedMasterKey and still decrypts existing payloads", async () => {
    // 1) Auto-init Standard bundle
    const standard = await getOrInitKeyBundle(db, cryptoUserId);
    expect(standard.vaultTier).toBe(VaultTier.STANDARD);
    expect(standard.masterKeyBase64).toBeTruthy();
    expect(standard.hasKmsWrap).toBe(true);

    const recordBefore = await db.userKey.findUniqueOrThrow({
      where: { userId: cryptoUserId },
    });
    expect(recordBefore.kmsWrappedMasterKey).toBeTruthy();

    // 2) Encrypt a payload under a map DEK wrapped by the Standard master key
    const master = await importMasterKeyRaw(
      Buffer.from(standard.masterKeyBase64!, "base64"),
      true
    );
    const dek = await generateMapDek(true);
    const wrappedDek = await wrapMapDek(dek, master);
    const originalPayload = await encryptPayload(
      { journal: "exile softens", v: 1 },
      dek
    );

    // 3) Client prepares ZK wraps (fast iterations for test)
    const vaultPass = "vault-passphrase-test";
    const recoveryKey = generateRecoveryKey();
    const passphraseWrap = await wrapMasterKeyWithPassphrase(
      master,
      vaultPass,
      TEST_ITERATIONS
    );
    const recoveryWrap = await wrapMasterKeyWithRecoveryKey(
      master,
      recoveryKey,
      TEST_ITERATIONS
    );
    const recoveryKeyHash = await hashRecoveryKey(recoveryKey);
    const wrappedMasterKey = serializeEnvelope(
      createZeroKnowledgeEnvelope(passphraseWrap, recoveryWrap)
    );

    // 4) Upgrade
    const upgraded = await upgradeToZeroKnowledge(db, cryptoUserId, {
      wrappedMasterKey,
      recoveryKeyHash,
    });
    expect(upgraded.vaultTier).toBe(VaultTier.ZERO_KNOWLEDGE);
    expect(upgraded.masterKeyBase64).toBeNull();
    expect(upgraded.hasKmsWrap).toBe(false);

    const recordAfter = await db.userKey.findUniqueOrThrow({
      where: { userId: cryptoUserId },
    });
    expect(recordAfter.kmsWrappedMasterKey).toBeNull();
    expect(recordAfter.recoveryKeyHash).toBe(recoveryKeyHash);

    const userAfter = await db.user.findUniqueOrThrow({
      where: { id: cryptoUserId },
    });
    expect(userAfter.vaultTier).toBe(VaultTier.ZERO_KNOWLEDGE);

    // 5) Unlock with passphrase and decrypt original payload — no re-encryption
    const envelope = parseEnvelope(recordAfter.wrappedMasterKey);
    const unlocked = await unwrapMasterKeyWithPassphrase(
      envelope.passphrase!,
      vaultPass,
      true
    );
    const restoredDek = await unwrapMapDek(wrappedDek, unlocked, true);
    const decrypted = await decryptPayload<{ journal: string; v: number }>(
      originalPayload,
      restoredDek
    );
    expect(decrypted).toEqual({ journal: "exile softens", v: 1 });

    // 6) Recovery key unlock also works
    const viaRecovery = await unwrapMasterKeyWithRecoveryKey(
      envelope.recovery!,
      recoveryKey,
      true
    );
    const dekViaRecovery = await unwrapMapDek(wrappedDek, viaRecovery, true);
    const again = await decryptPayload(originalPayload, dekViaRecovery);
    expect(again).toEqual({ journal: "exile softens", v: 1 });
  });

  it("recovers passphrase with Recovery Key", async () => {
    const standard = await getOrInitKeyBundle(db, cryptoUserId);
    const master = await importMasterKeyRaw(
      Buffer.from(standard.masterKeyBase64!, "base64"),
      true
    );

    const recoveryKey = generateRecoveryKey();
    const oldPass = "old-vault-pass";
    const newPass = "new-vault-pass";
    const passphraseWrap = await wrapMasterKeyWithPassphrase(
      master,
      oldPass,
      TEST_ITERATIONS
    );
    const recoveryWrap = await wrapMasterKeyWithRecoveryKey(
      master,
      recoveryKey,
      TEST_ITERATIONS
    );
    const recoveryKeyHash = await hashRecoveryKey(recoveryKey);

    await upgradeToZeroKnowledge(db, cryptoUserId, {
      wrappedMasterKey: serializeEnvelope(
        createZeroKnowledgeEnvelope(passphraseWrap, recoveryWrap)
      ),
      recoveryKeyHash,
    });

    // Simulate client: unlock with recovery, re-wrap with new passphrase
    const unlocked = await unwrapMasterKeyWithRecoveryKey(
      recoveryWrap,
      recoveryKey,
      true
    );
    const newPassWrap = await wrapMasterKeyWithPassphrase(
      unlocked,
      newPass,
      TEST_ITERATIONS
    );
    const sameRecoveryWrap = await wrapMasterKeyWithRecoveryKey(
      unlocked,
      recoveryKey,
      TEST_ITERATIONS
    );

    const recovered = await recoverWithRecoveryKey(db, cryptoUserId, {
      recoveryKey,
      wrappedMasterKey: serializeEnvelope(
        createZeroKnowledgeEnvelope(newPassWrap, sameRecoveryWrap)
      ),
    });
    expect(recovered.vaultTier).toBe(VaultTier.ZERO_KNOWLEDGE);

    const record = await db.userKey.findUniqueOrThrow({
      where: { userId: cryptoUserId },
    });
    const env = parseEnvelope(record.wrappedMasterKey);
    const withNewPass = await unwrapMasterKeyWithPassphrase(
      env.passphrase!,
      newPass,
      true
    );
    const rawA = await exportMasterKeyRaw(master);
    const rawB = await exportMasterKeyRaw(withNewPass);
    expect(Buffer.from(rawA).equals(Buffer.from(rawB))).toBe(true);

    await expect(
      unwrapMasterKeyWithPassphrase(env.passphrase!, oldPass, true)
    ).rejects.toThrow();
  });
});
