import {
  AES_KEY_BITS,
  PBKDF2_ITERATIONS,
  PBKDF2_SALT_BYTES,
} from "./constants";
import {
  base64ToBytes,
  bytesToBase64,
  toArrayBuffer,
  utf8ToBytes,
} from "./encoding";

export type PassphraseWrap = {
  /** base64 salt */
  salt: string;
  iterations: number;
  /** base64 AES-KW wrapped master key */
  wrappedKey: string;
};

function getSubtle(): SubtleCrypto {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error("WebCrypto SubtleCrypto is not available");
  }
  return subtle;
}

async function importPasswordMaterial(secret: string): Promise<CryptoKey> {
  return getSubtle().importKey(
    "raw",
    toArrayBuffer(utf8ToBytes(secret)),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
}

/**
 * Derive an AES-KW key encryption key from a passphrase via PBKDF2-SHA256.
 */
export async function derivePassphraseKek(
  passphrase: string,
  salt: Uint8Array,
  iterations: number = PBKDF2_ITERATIONS
): Promise<CryptoKey> {
  const material = await importPasswordMaterial(passphrase);
  return getSubtle().deriveKey(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt: toArrayBuffer(salt),
      iterations,
    },
    material,
    { name: "AES-KW", length: AES_KEY_BITS },
    false,
    ["wrapKey", "unwrapKey"]
  );
}

/**
 * Wrap a User Master Key with a passphrase-derived KEK (PBKDF2-SHA256 → AES-KW).
 */
export async function wrapMasterKeyWithPassphrase(
  masterKey: CryptoKey,
  passphrase: string,
  iterations: number = PBKDF2_ITERATIONS
): Promise<PassphraseWrap> {
  const salt = crypto.getRandomValues(new Uint8Array(PBKDF2_SALT_BYTES));
  const kek = await derivePassphraseKek(passphrase, salt, iterations);
  const wrapped = await getSubtle().wrapKey("raw", masterKey, kek, "AES-KW");

  return {
    salt: bytesToBase64(salt),
    iterations,
    wrappedKey: bytesToBase64(new Uint8Array(wrapped)),
  };
}

/**
 * Unwrap a User Master Key with a passphrase. Wrong passphrase → AES-KW throws.
 */
export async function unwrapMasterKeyWithPassphrase(
  wrap: PassphraseWrap,
  passphrase: string,
  extractable = true
): Promise<CryptoKey> {
  const salt = base64ToBytes(wrap.salt);
  const kek = await derivePassphraseKek(passphrase, salt, wrap.iterations);

  return getSubtle().unwrapKey(
    "raw",
    toArrayBuffer(base64ToBytes(wrap.wrappedKey)),
    kek,
    "AES-KW",
    { name: "AES-KW", length: AES_KEY_BITS },
    extractable,
    ["wrapKey", "unwrapKey"]
  );
}
