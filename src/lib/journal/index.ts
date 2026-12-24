export type {
  DecryptedJournalEntry,
  EncryptedJournalRecord,
  EncryptedJournalWrite,
  JournalLegacyPlaintext,
  JournalListResponse,
  JournalPayload,
} from "./types";

export {
  extractLegacyPlaintext,
  hasLegacyPlaintext,
  payloadsEqual,
  toJournalPayload,
} from "./payload";

export {
  JournalVaultLockedError,
  clearJournalAdapterMemory,
  convertAllLegacyJournalEntries,
  convertLegacyJournalRecord,
  decryptJournalRecord,
  decryptJournalRecords,
  deleteJournalEntries,
  deleteJournalEntry,
  ensureJournalDek,
  listAllJournalEntries,
  listGlobalJournalHistory,
  listNodeJournalHistory,
  loadLatestJournalEntry,
  saveJournalEntry,
} from "./client";
