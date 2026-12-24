import type { EncryptedPayload } from "@/lib/crypto/payload";
import type { JournalEntry as UiJournalEntry } from "@/features/workspace/types/Journal";

/** Sensitive journal fields encrypted together with the per-user journal DEK. */
export type JournalPayload = {
  v: 1;
  title: string | null;
  content: string | null;
  contentJson: unknown;
  contentText: string | null;
  contentHtml: string | null;
  speakers: string[];
};

export type JournalLegacyPlaintext = {
  title: string | null;
  content: string | null;
  contentJson: unknown;
  contentText: string | null;
  contentHtml: string | null;
  speakers: string[];
};

export type EncryptedJournalRecord = {
  id: string;
  userId: string;
  nodeId: string | null;
  mapId: string | null;
  partId: string | null;
  conflictId: string | null;
  journalType: string | null;
  contentVersion: number;
  ciphertext: string | null;
  iv: string | null;
  keyVersion: number | null;
  schemaVersion: number;
  createdAt: string;
  updatedAt: string;
  /** Present only for the owner while the row is still plaintext. */
  legacyPlaintext?: JournalLegacyPlaintext;
};

export type EncryptedJournalWrite = EncryptedPayload & {
  journalType?: string | null;
  nodeId?: string | null;
  mapId?: string | null;
  partId?: string | null;
  conflictId?: string | null;
};

export type EncryptedJournalConvert = EncryptedPayload & {
  expectedUpdatedAt: string;
};

export type JournalListResponse = {
  wrappedJournalKey: string | null;
  entries: EncryptedJournalRecord[];
};

export type DecryptedJournalEntry = UiJournalEntry & {
  userId?: string;
  mapId?: string | null;
  partId?: string | null;
  conflictId?: string | null;
};
