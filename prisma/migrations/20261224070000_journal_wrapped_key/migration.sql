-- Phase 1: per-user journal DEK wrapped with the User Master Key.
-- Journal entries already have ciphertext/iv columns from the encrypted foundation.
-- This additive column stores the AES-KW wrap. First writer wins, same as Parts Bank.

ALTER TABLE "UserKey"
ADD COLUMN IF NOT EXISTS "wrappedJournalKey" TEXT;
