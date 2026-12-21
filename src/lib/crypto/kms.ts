import { createHash, webcrypto } from "node:crypto";
import { AES_KEY_BITS } from "./constants";
import {
  base64ToBytes,
  bytesToBase64,
  toArrayBuffer,
  utf8ToBytes,
} from "./encoding";

/**
 * Pluggable Key Management Service for Tier 1 Standard mode.
 * Local/dev: AES-KW with VAULT_KMS_KEY from env.
 * Production: swap in an AwsKmsProvider implementing the same interface.
 */
export interface KmsProvider {
  /** Wrap raw 32-byte master key material; returns opaque base64 ciphertext. */
  wrapKey(rawKeyBytes: Uint8Array): Promise<string>;
  /** Unwrap to raw 32-byte master key material. */
  unwrapKey(wrappedKeyBase64: string): Promise<Uint8Array>;
}

const subtle = webcrypto.subtle;

/**
 * Local-dev / self-hosted KMS backed by VAULT_KMS_KEY.
 * Accepts a base64 32-byte key, or any string (HKDF-SHA256 derived to 256 bits).
 */
export class LocalEnvKmsProvider implements KmsProvider {
  private kekPromise: Promise<CryptoKey>;

  constructor(secret: string = process.env.VAULT_KMS_KEY ?? "") {
    if (!secret) {
      throw new Error(
        "VAULT_KMS_KEY is not set. Add it to .env (see .env.example) or run pnpm setup:local."
      );
    }
    this.kekPromise = importLocalKek(secret);
  }

  async wrapKey(rawKeyBytes: Uint8Array): Promise<string> {
    if (rawKeyBytes.byteLength !== 32) {
      throw new Error("Master key material must be 32 bytes");
    }
    const kek = await this.kekPromise;
    const key = await subtle.importKey(
      "raw",
      toArrayBuffer(rawKeyBytes),
      { name: "AES-KW", length: AES_KEY_BITS },
      true,
      ["wrapKey", "unwrapKey"]
    );
    const wrapped = await subtle.wrapKey("raw", key, kek, "AES-KW");
    return bytesToBase64(new Uint8Array(wrapped));
  }

  async unwrapKey(wrappedKeyBase64: string): Promise<Uint8Array> {
    const kek = await this.kekPromise;
    const unwrapped = await subtle.unwrapKey(
      "raw",
      toArrayBuffer(base64ToBytes(wrappedKeyBase64)),
      kek,
      "AES-KW",
      { name: "AES-KW", length: AES_KEY_BITS },
      true,
      ["wrapKey", "unwrapKey"]
    );
    const raw = await subtle.exportKey("raw", unwrapped);
    return new Uint8Array(raw);
  }
}

/**
 * Stub showing how production can swap to AWS KMS without changing call sites.
 * Not wired by default — implement with @aws-sdk/client-kms when ready.
 */
export class AwsKmsProvider implements KmsProvider {
  constructor(private readonly keyId: string = process.env.AWS_KMS_KEY_ID ?? "") {
    if (!this.keyId) {
      throw new Error("AWS_KMS_KEY_ID is required for AwsKmsProvider");
    }
  }

  async wrapKey(_rawKeyBytes: Uint8Array): Promise<string> {
    throw new Error(
      "AwsKmsProvider is a production stub. Install AWS SDK and implement Encrypt/Decrypt, or use LocalEnvKmsProvider."
    );
  }

  async unwrapKey(_wrappedKeyBase64: string): Promise<Uint8Array> {
    throw new Error(
      "AwsKmsProvider is a production stub. Install AWS SDK and implement Encrypt/Decrypt, or use LocalEnvKmsProvider."
    );
  }
}

let defaultProvider: KmsProvider | null = null;

/** Resolve the active KMS provider (cached). Defaults to LocalEnvKmsProvider. */
export function getKmsProvider(): KmsProvider {
  if (defaultProvider) return defaultProvider;

  if (process.env.VAULT_KMS_PROVIDER === "aws") {
    defaultProvider = new AwsKmsProvider();
  } else {
    defaultProvider = new LocalEnvKmsProvider();
  }
  return defaultProvider;
}

/** Test helper — reset the cached provider between cases. */
export function resetKmsProviderForTests(): void {
  defaultProvider = null;
}

/** Test helper — inject a provider. */
export function setKmsProviderForTests(provider: KmsProvider | null): void {
  defaultProvider = provider;
}

async function importLocalKek(secret: string): Promise<CryptoKey> {
  let raw: Uint8Array;

  try {
    const decoded = base64ToBytes(secret);
    if (decoded.byteLength === 32) {
      raw = decoded;
    } else {
      raw = await deriveKekViaHkdf(secret);
    }
  } catch {
    raw = await deriveKekViaHkdf(secret);
  }

  return subtle.importKey(
    "raw",
    toArrayBuffer(raw),
    { name: "AES-KW", length: AES_KEY_BITS },
    false,
    ["wrapKey", "unwrapKey"]
  );
}

/**
 * Derive a stable 256-bit KEK from an arbitrary secret string via HKDF-SHA256.
 * Lets local .env use either a raw base64 key or a passphrase-like value.
 */
async function deriveKekViaHkdf(secret: string): Promise<Uint8Array> {
  // Use a fixed, non-secret salt label for local-dev derivation (domain separation only).
  const salt = createHash("sha256")
    .update("parts-studio-local-kms-v1")
    .digest();

  const baseKey = await subtle.importKey(
    "raw",
    toArrayBuffer(utf8ToBytes(secret)),
    "HKDF",
    false,
    ["deriveBits"]
  );

  const bits = await subtle.deriveBits(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: toArrayBuffer(new Uint8Array(salt)),
      info: toArrayBuffer(utf8ToBytes("vault-kms-aes-kw")),
    },
    baseKey,
    AES_KEY_BITS
  );

  return new Uint8Array(bits);
}
