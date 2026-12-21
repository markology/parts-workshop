/** Payload / envelope schema version for encrypted blobs. */
export const SCHEMA_VERSION = 1 as const;

/** Default key version for newly minted keys. */
export const DEFAULT_KEY_VERSION = 1 as const;

/**
 * PBKDF2-HMAC-SHA256 iteration count (OWASP password storage cheat sheet).
 * High enough to slow offline guessing; stored per wrap so it can rise later.
 */
export const PBKDF2_ITERATIONS = 600_000;

/** AES-GCM IV length in bytes (96-bit nonce, NIST recommendation). */
export const AES_GCM_IV_BYTES = 12;

/** Salt length for PBKDF2 (128-bit). */
export const PBKDF2_SALT_BYTES = 16;

/** AES-256 key length in bits. */
export const AES_KEY_BITS = 256;

/** Human-readable recovery key: 8 groups of 4 Crockford base32 chars. */
export const RECOVERY_KEY_GROUPS = 8;
export const RECOVERY_KEY_GROUP_LEN = 4;

/** Prefix so recovery keys are recognizable in password managers. */
export const RECOVERY_KEY_PREFIX = "PS";
