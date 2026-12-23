-- Parts Bank lifecycle: ACTIVE / FADED / MERGED / SPLIT.
-- Human-readable names, notes, and transformation history stay in ciphertext.

DO $$ BEGIN
  CREATE TYPE "PartBankStatus" AS ENUM ('ACTIVE', 'FADED', 'MERGED', 'SPLIT');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "Part"
ADD COLUMN IF NOT EXISTS "bankStatus" "PartBankStatus" NOT NULL DEFAULT 'ACTIVE';

ALTER TABLE "Part"
ADD COLUMN IF NOT EXISTS "fadedAt" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "Part_userId_scope_bankStatus_idx"
ON "Part"("userId", "scope", "bankStatus");
