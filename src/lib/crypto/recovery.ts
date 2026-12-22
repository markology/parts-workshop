import {
  AES_KEY_BITS,
  PBKDF2_ITERATIONS,
  PBKDF2_SALT_BYTES,
  RECOVERY_KEY_GROUP_LEN,
  RECOVERY_KEY_GROUPS,
  RECOVERY_KEY_PREFIX,
} from "./constants";
import { bytesToBase64, toArrayBuffer, utf8ToBytes } from "./encoding";
import {
  type PassphraseWrap,
  unwrapMasterKeyWithPassphrase,
  wrapMasterKeyWithPassphrase,
} from "./passphrase";

/** Crockford base32 (no I, L, O, U) — friendly for password managers / printouts. */
const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

function getSubtle(): SubtleCrypto {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error("WebCrypto SubtleCrypto is not available");
  }
  return subtle;
}

function randomCrockford(length: number): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  let out = "";
  for (let i = 0; i < length; i++) {
    out += CROCKFORD[bytes[i]! % CROCKFORD.length];
  }
  return out;
}

/**
 * Generate a human-readable Recovery Key.
 * Format: PS-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX
 * Safe for password managers and .txt download.
 */
export function generateRecoveryKey(): string {
  const groups: string[] = [];
  for (let i = 0; i < RECOVERY_KEY_GROUPS; i++) {
    groups.push(randomCrockford(RECOVERY_KEY_GROUP_LEN));
  }
  return `${RECOVERY_KEY_PREFIX}-${groups.join("-")}`;
}

/** Normalize recovery key input (strip spaces, uppercase). */
export function normalizeRecoveryKey(recoveryKey: string): string {
  return recoveryKey.trim().toUpperCase().replace(/\s+/g, "");
}

/**
 * SHA-256 hash of the normalized recovery key (base64).
 * Stored server-side so recover/reset can verify possession without keeping the key.
 */
export async function hashRecoveryKey(recoveryKey: string): Promise<string> {
  const normalized = normalizeRecoveryKey(recoveryKey);
  const digest = await getSubtle().digest(
    "SHA-256",
    toArrayBuffer(utf8ToBytes(normalized))
  );
  return bytesToBase64(new Uint8Array(digest));
}

export async function verifyRecoveryKeyHash(
  recoveryKey: string,
  expectedHash: string
): Promise<boolean> {
  const actual = await hashRecoveryKey(recoveryKey);
  if (actual.length !== expectedHash.length) return false;
  // Constant-time-ish compare on equal-length base64 strings
  let diff = 0;
  for (let i = 0; i < actual.length; i++) {
    diff |= actual.charCodeAt(i) ^ expectedHash.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Wrap master key with a recovery-key-derived KEK.
 * Uses PBKDF2-SHA256 (same path as passphrase) with a fresh salt.
 */
export async function wrapMasterKeyWithRecoveryKey(
  masterKey: CryptoKey,
  recoveryKey: string,
  iterations: number = PBKDF2_ITERATIONS
): Promise<PassphraseWrap> {
  return wrapMasterKeyWithPassphrase(
    masterKey,
    normalizeRecoveryKey(recoveryKey),
    iterations
  );
}

/** Unwrap master key using the Recovery Key. */
export async function unwrapMasterKeyWithRecoveryKey(
  wrap: PassphraseWrap,
  recoveryKey: string,
  extractable = true
): Promise<CryptoKey> {
  return unwrapMasterKeyWithPassphrase(
    wrap,
    normalizeRecoveryKey(recoveryKey),
    extractable
  );
}

/**
 * Derive a recovery KEK via PBKDF2 then HKDF-SHA256 for domain separation.
 * Exposed for tests / advanced callers; default wrap path uses PBKDF2→AES-KW.
 */
export async function deriveRecoveryKekWithHkdf(
  recoveryKey: string,
  salt: Uint8Array,
  info: string = "parts-studio-recovery-v1"
): Promise<CryptoKey> {
  const material = await getSubtle().importKey(
    "raw",
    toArrayBuffer(utf8ToBytes(normalizeRecoveryKey(recoveryKey))),
    "PBKDF2",
    false,
    ["deriveBits"]
  );

  const bits = await getSubtle().deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt: toArrayBuffer(salt),
      iterations: PBKDF2_ITERATIONS,
    },
    material,
    AES_KEY_BITS
  );

  const hkdfKey = await getSubtle().importKey("raw", bits, "HKDF", false, [
    "deriveKey",
  ]);

  return getSubtle().deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: toArrayBuffer(new Uint8Array(PBKDF2_SALT_BYTES)),
      info: toArrayBuffer(utf8ToBytes(info)),
    },
    hkdfKey,
    { name: "AES-KW", length: AES_KEY_BITS },
    false,
    ["wrapKey", "unwrapKey"]
  );
}

export type { PassphraseWrap };
