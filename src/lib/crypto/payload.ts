import {
  AES_GCM_IV_BYTES,
  AES_KEY_BITS,
  DEFAULT_KEY_VERSION,
  SCHEMA_VERSION,
} from "./constants";
import {
  base64ToBytes,
  bytesToBase64,
  bytesToUtf8,
  toArrayBuffer,
  utf8ToBytes,
} from "./encoding";

/**
 * Versioned encrypted payload stored in Postgres ciphertext/iv columns.
 * schemaVersion is always 1 for this Phase 1 format.
 */
export type EncryptedPayload = {
  ciphertext: string;
  iv: string;
  keyVersion: number;
  schemaVersion: typeof SCHEMA_VERSION;
};

export type EncryptPayloadOptions = {
  keyVersion?: number;
};

function getSubtle(): SubtleCrypto {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error("WebCrypto SubtleCrypto is not available");
  }
  return subtle;
}

/**
 * Encrypt an arbitrary JSON-serializable value with AES-256-GCM.
 * Uses a fresh 96-bit random IV on every write.
 */
export async function encryptPayload(
  plaintext: unknown,
  key: CryptoKey,
  options: EncryptPayloadOptions = {}
): Promise<EncryptedPayload> {
  const subtle = getSubtle();
  const iv = crypto.getRandomValues(new Uint8Array(AES_GCM_IV_BYTES));
  const encoded = utf8ToBytes(JSON.stringify(plaintext));

  const cipherBuf = await subtle.encrypt(
    { name: "AES-GCM", iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(encoded)
  );

  return {
    ciphertext: bytesToBase64(new Uint8Array(cipherBuf)),
    iv: bytesToBase64(iv),
    keyVersion: options.keyVersion ?? DEFAULT_KEY_VERSION,
    schemaVersion: SCHEMA_VERSION,
  };
}

/**
 * Decrypt a versioned payload. Corrupted ciphertext/IV (auth tag failure)
 * causes WebCrypto to throw — callers should treat that as tamper rejection.
 */
export async function decryptPayload<T = unknown>(
  payload: EncryptedPayload,
  key: CryptoKey
): Promise<T> {
  if (payload.schemaVersion !== SCHEMA_VERSION) {
    throw new Error(
      `Unsupported encrypted payload schemaVersion: ${payload.schemaVersion}`
    );
  }

  const subtle = getSubtle();
  const iv = base64ToBytes(payload.iv);
  if (iv.byteLength !== AES_GCM_IV_BYTES) {
    throw new Error("Invalid IV length for AES-GCM payload");
  }

  const ciphertext = base64ToBytes(payload.ciphertext);
  const plainBuf = await subtle.decrypt(
    { name: "AES-GCM", iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(ciphertext)
  );

  return JSON.parse(bytesToUtf8(new Uint8Array(plainBuf))) as T;
}

/** Import a raw AES-256-GCM key from bytes. */
export async function importAesGcmKey(
  raw: Uint8Array,
  extractable = false
): Promise<CryptoKey> {
  return getSubtle().importKey(
    "raw",
    toArrayBuffer(raw),
    { name: "AES-GCM", length: AES_KEY_BITS },
    extractable,
    ["encrypt", "decrypt"]
  );
}

/** Import a raw AES-256-GCM key from base64. */
export async function importAesGcmKeyFromBase64(
  rawBase64: string,
  extractable = false
): Promise<CryptoKey> {
  return importAesGcmKey(base64ToBytes(rawBase64), extractable);
}

/** Export an extractable AES key to raw base64. */
export async function exportAesGcmKeyToBase64(key: CryptoKey): Promise<string> {
  const raw = await getSubtle().exportKey("raw", key);
  return bytesToBase64(new Uint8Array(raw));
}
