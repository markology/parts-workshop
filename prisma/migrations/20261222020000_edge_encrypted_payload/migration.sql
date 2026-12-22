-- Phase 1 PR 3: encrypt edge labels/notes. Topology columns stay plaintext for FKs.
ALTER TABLE "Edge"
ADD COLUMN IF NOT EXISTS "ciphertext" TEXT,
ADD COLUMN IF NOT EXISTS "iv" TEXT,
ADD COLUMN IF NOT EXISTS "keyVersion" INTEGER,
ADD COLUMN IF NOT EXISTS "schemaVersion" INTEGER NOT NULL DEFAULT 1;
