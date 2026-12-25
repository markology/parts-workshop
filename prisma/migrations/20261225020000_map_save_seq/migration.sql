-- Lets the server ignore a map save that is older than one already stored.
-- Needed when an exit save and an in-flight save finish out of order.

ALTER TABLE "Map"
ADD COLUMN IF NOT EXISTS "saveSeq" INTEGER NOT NULL DEFAULT 0;
