import { AES_KEY_BITS } from "./constants";
import { base64ToBytes, bytesToBase64, toArrayBuffer } from "./encoding";

function getSubtle(): SubtleCrypto {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error("WebCrypto SubtleCrypto is not available");
  }
  return subtle;
}

/**
 * Generate a User Master Key (UMK) as AES-KW.
 * Its only job is wrapping/unwrapping per-map DEKs — never encrypts row payloads directly.
 * Extractable so it can be KMS-/passphrase-/recovery-wrapped for storage.
 */
export async function generateMasterKey(
  extractable = true
): Promise<CryptoKey> {
  return getSubtle().generateKey(
    { name: "AES-KW", length: AES_KEY_BITS },
    extractable,
    ["wrapKey", "unwrapKey"]
  );
}

/**
 * Generate a per-map Data Encryption Key (DEK) for AES-256-GCM payloads.
 * Upgrading Standard → Zero-Knowledge never re-encrypts rows — only re-wraps the UMK.
 */
export async function generateMapDek(extractable = true): Promise<CryptoKey> {
  return getSubtle().generateKey(
    { name: "AES-GCM", length: AES_KEY_BITS },
    extractable,
    ["encrypt", "decrypt"]
  );
}

/**
 * Generate a per-user Parts Bank DEK (AES-256-GCM).
 * Wrapped with the User Master Key via AES-KW so bank entries decrypt on any map
 * in both Standard and Zero-Knowledge modes without other maps' DEKs.
 */
export async function generatePartsBankDek(
  extractable = true
): Promise<CryptoKey> {
  return generateMapDek(extractable);
}

/**
 * Generate a per-user journal DEK (AES-256-GCM).
 * Many journal entries are global or have no mapId, so a per-map key does not fit.
 */
export async function generateJournalDek(
  extractable = true
): Promise<CryptoKey> {
  return generateMapDek(extractable);
}

/** Import raw 32-byte material as an AES-KW master key. */
export async function importMasterKeyRaw(
  raw: Uint8Array,
  extractable = true
): Promise<CryptoKey> {
  return getSubtle().importKey(
    "raw",
    toArrayBuffer(raw),
    { name: "AES-KW", length: AES_KEY_BITS },
    extractable,
    ["wrapKey", "unwrapKey"]
  );
}

/** Import raw master key from base64. */
export async function importMasterKeyFromBase64(
  rawBase64: string,
  extractable = true
): Promise<CryptoKey> {
  return importMasterKeyRaw(base64ToBytes(rawBase64), extractable);
}

/** Export an extractable master key to raw base64. */
export async function exportMasterKeyToBase64(key: CryptoKey): Promise<string> {
  const raw = await getSubtle().exportKey("raw", key);
  return bytesToBase64(new Uint8Array(raw));
}

/** Export master key raw bytes (requires extractable key). */
export async function exportMasterKeyRaw(key: CryptoKey): Promise<Uint8Array> {
  const raw = await getSubtle().exportKey("raw", key);
  return new Uint8Array(raw);
}

/** Wrap a map DEK with the user's master key (AES-KW). */
export async function wrapMapDek(
  dek: CryptoKey,
  masterKey: CryptoKey
): Promise<string> {
  const wrapped = await getSubtle().wrapKey("raw", dek, masterKey, "AES-KW");
  return bytesToBase64(new Uint8Array(wrapped));
}

/** Unwrap a map DEK previously wrapped with the user's master key. */
export async function unwrapMapDek(
  wrappedDekBase64: string,
  masterKey: CryptoKey,
  extractable = false
): Promise<CryptoKey> {
  return getSubtle().unwrapKey(
    "raw",
    toArrayBuffer(base64ToBytes(wrappedDekBase64)),
    masterKey,
    "AES-KW",
    { name: "AES-GCM", length: AES_KEY_BITS },
    extractable,
    ["encrypt", "decrypt"]
  );
}

/** Wrap the Parts Bank DEK with the User Master Key (AES-KW). */
export async function wrapPartsBankDek(
  dek: CryptoKey,
  masterKey: CryptoKey
): Promise<string> {
  return wrapMapDek(dek, masterKey);
}

/** Unwrap the Parts Bank DEK with the User Master Key (AES-KW). */
export async function unwrapPartsBankDek(
  wrappedDekBase64: string,
  masterKey: CryptoKey,
  extractable = false
): Promise<CryptoKey> {
  return unwrapMapDek(wrappedDekBase64, masterKey, extractable);
}

/** Wrap the journal DEK with the User Master Key (AES-KW). */
export async function wrapJournalDek(
  dek: CryptoKey,
  masterKey: CryptoKey
): Promise<string> {
  return wrapMapDek(dek, masterKey);
}

/** Unwrap the journal DEK with the User Master Key (AES-KW). */
export async function unwrapJournalDek(
  wrappedDekBase64: string,
  masterKey: CryptoKey,
  extractable = false
): Promise<CryptoKey> {
  return unwrapMapDek(wrappedDekBase64, masterKey, extractable);
}
