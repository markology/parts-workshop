-- Phase 1 PR 4: user-level Parts Bank.
-- Map-scoped Part rows from PR #7 stay MAP-scoped. Bank profiles use a per-user
-- DEK wrapped with the User Master Key (AES-KW) and stored on UserKey.

DO $$ BEGIN
  CREATE TYPE "PartScope" AS ENUM ('MAP', 'BANK');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "UserKey"
ADD COLUMN IF NOT EXISTS "wrappedPartsBankKey" TEXT;

ALTER TABLE "Part"
ADD COLUMN IF NOT EXISTS "scope" "PartScope" NOT NULL DEFAULT 'MAP';

CREATE INDEX IF NOT EXISTS "Part_userId_scope_idx" ON "Part"("userId", "scope");

ALTER TABLE "Node"
ADD COLUMN IF NOT EXISTS "bankPartId" TEXT;

CREATE INDEX IF NOT EXISTS "Node_bankPartId_idx" ON "Node"("bankPartId");

DO $$ BEGIN
  ALTER TABLE "Node"
  ADD CONSTRAINT "Node_bankPartId_fkey"
  FOREIGN KEY ("bankPartId") REFERENCES "Part"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
