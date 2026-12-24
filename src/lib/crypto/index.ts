/**
 * Parts Studio client-side encryption primitives (WebCrypto only).
 * Keys and secrets must never be logged or written to localStorage.
 */

export {
  SCHEMA_VERSION,
  DEFAULT_KEY_VERSION,
  PBKDF2_ITERATIONS,
  AES_GCM_IV_BYTES,
  RECOVERY_KEY_PREFIX,
} from "./constants";

export {
  bytesToBase64,
  base64ToBytes,
  utf8ToBytes,
  bytesToUtf8,
} from "./encoding";

export {
  type EncryptedPayload,
  encryptPayload,
  decryptPayload,
  importAesGcmKey,
  importAesGcmKeyFromBase64,
  exportAesGcmKeyToBase64,
} from "./payload";

export {
  generateMasterKey,
  generateMapDek,
  generatePartsBankDek,
  generateJournalDek,
  importMasterKeyRaw,
  importMasterKeyFromBase64,
  exportMasterKeyToBase64,
  exportMasterKeyRaw,
  wrapMapDek,
  unwrapMapDek,
  wrapPartsBankDek,
  unwrapPartsBankDek,
  wrapJournalDek,
  unwrapJournalDek,
} from "./keys";

export {
  type PassphraseWrap,
  derivePassphraseKek,
  wrapMasterKeyWithPassphrase,
  unwrapMasterKeyWithPassphrase,
} from "./passphrase";

export {
  generateRecoveryKey,
  normalizeRecoveryKey,
  hashRecoveryKey,
  verifyRecoveryKeyHash,
  wrapMasterKeyWithRecoveryKey,
  unwrapMasterKeyWithRecoveryKey,
  deriveRecoveryKekWithHkdf,
} from "./recovery";

export {
  type MasterKeyEnvelope,
  createEmptyEnvelope,
  createZeroKnowledgeEnvelope,
  serializeEnvelope,
  parseEnvelope,
  assertZeroKnowledgeEnvelope,
} from "./envelope";

export {
  setMasterKey,
  getMasterKey,
  hasMasterKey,
  setMapDek,
  getMapDek,
  setPartsBankDek,
  getPartsBankDek,
  setJournalDek,
  getJournalDek,
  clearKeys,
  getHeldMapDekCount,
} from "./keyHolder";
