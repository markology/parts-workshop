-- Phase 1 foundation: encryptable payload columns, Node/Edge tables,
-- UserKey/Session/Asset/MapShare, and schema drift that previously lived only via db push.

-- CreateEnum
CREATE TYPE "VaultTier" AS ENUM ('STANDARD', 'ZERO_KNOWLEDGE');

-- CreateEnum
CREATE TYPE "NodeKind" AS ENUM ('PART', 'IMPRESSION', 'RELATIONSHIP');

-- CreateEnum
CREATE TYPE "AssetKind" AS ENUM ('PART_ART', 'BODY_MAP');

-- CreateEnum
CREATE TYPE "MapShareRole" AS ENUM ('VIEWER', 'EDITOR');

-- Drop unused SoothingTechnique join (removed from schema; was never used by app routes)
ALTER TABLE "_PartSoothing" DROP CONSTRAINT IF EXISTS "_PartSoothing_A_fkey";
ALTER TABLE "_PartSoothing" DROP CONSTRAINT IF EXISTS "_PartSoothing_B_fkey";
DROP TABLE IF EXISTS "_PartSoothing";
ALTER TABLE "SoothingTechnique" DROP CONSTRAINT IF EXISTS "SoothingTechnique_userId_fkey";
DROP TABLE IF EXISTS "SoothingTechnique";

-- User: subscription + vault prefs
ALTER TABLE "User"
ADD COLUMN IF NOT EXISTS "stripeCustomerId" TEXT,
ADD COLUMN IF NOT EXISTS "subscriptionTier" TEXT,
ADD COLUMN IF NOT EXISTS "subscriptionStatus" TEXT,
ADD COLUMN IF NOT EXISTS "preferences" JSONB,
ADD COLUMN IF NOT EXISTS "onboardingState" JSONB,
ADD COLUMN IF NOT EXISTS "vaultTier" "VaultTier" NOT NULL DEFAULT 'STANDARD';

-- Map: sample flag + encryptable payload (keep plaintext title/nodes/edges for current routes)
ALTER TABLE "Map"
ADD COLUMN IF NOT EXISTS "thumbnail" TEXT,
ADD COLUMN IF NOT EXISTS "isSample" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS "wrappedMapKey" TEXT,
ADD COLUMN IF NOT EXISTS "ciphertext" TEXT,
ADD COLUMN IF NOT EXISTS "iv" TEXT,
ADD COLUMN IF NOT EXISTS "keyVersion" INTEGER,
ADD COLUMN IF NOT EXISTS "schemaVersion" INTEGER NOT NULL DEFAULT 1;

CREATE INDEX IF NOT EXISTS "Map_userId_idx" ON "Map"("userId");

-- Part: legacy fields that were schema-only + encryptable payload
ALTER TABLE "Part"
ADD COLUMN IF NOT EXISTS "name" TEXT NOT NULL DEFAULT '',
ADD COLUMN IF NOT EXISTS "image" TEXT,
ADD COLUMN IF NOT EXISTS "partType" TEXT NOT NULL DEFAULT 'custom',
ADD COLUMN IF NOT EXISTS "customPartType" TEXT,
ADD COLUMN IF NOT EXISTS "age" INTEGER,
ADD COLUMN IF NOT EXISTS "gender" TEXT,
ADD COLUMN IF NOT EXISTS "needs" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN IF NOT EXISTS "fears" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN IF NOT EXISTS "customImpressionBuckets" JSONB,
ADD COLUMN IF NOT EXISTS "ciphertext" TEXT,
ADD COLUMN IF NOT EXISTS "iv" TEXT,
ADD COLUMN IF NOT EXISTS "keyVersion" INTEGER,
ADD COLUMN IF NOT EXISTS "schemaVersion" INTEGER NOT NULL DEFAULT 1;

CREATE INDEX IF NOT EXISTS "Part_userId_idx" ON "Part"("userId");

-- JournalEntry: map link + speakers/journalType drift + encryptable payload
ALTER TABLE "JournalEntry"
ADD COLUMN IF NOT EXISTS "journalType" TEXT,
ADD COLUMN IF NOT EXISTS "speakers" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN IF NOT EXISTS "mapId" TEXT,
ADD COLUMN IF NOT EXISTS "partId" TEXT,
ADD COLUMN IF NOT EXISTS "ciphertext" TEXT,
ADD COLUMN IF NOT EXISTS "iv" TEXT,
ADD COLUMN IF NOT EXISTS "keyVersion" INTEGER,
ADD COLUMN IF NOT EXISTS "schemaVersion" INTEGER NOT NULL DEFAULT 1;

CREATE INDEX IF NOT EXISTS "JournalEntry_mapId_idx" ON "JournalEntry"("mapId");
CREATE INDEX IF NOT EXISTS "JournalEntry_partId_idx" ON "JournalEntry"("partId");

-- UserKey
CREATE TABLE "UserKey" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "wrappedMasterKey" TEXT NOT NULL,
    "kmsWrappedMasterKey" TEXT,
    "recoveryKeyHash" TEXT,
    "keyVersion" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserKey_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "UserKey_userId_key" ON "UserKey"("userId");
CREATE INDEX "UserKey_userId_idx" ON "UserKey"("userId");

-- Node (encrypted map graph nodes; coexist with Map.nodes JSON)
CREATE TABLE "Node" (
    "id" TEXT NOT NULL,
    "mapId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" "NodeKind" NOT NULL,
    "partId" TEXT,
    "ciphertext" TEXT NOT NULL,
    "iv" TEXT NOT NULL,
    "keyVersion" INTEGER NOT NULL DEFAULT 1,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Node_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Node_userId_idx" ON "Node"("userId");
CREATE INDEX "Node_mapId_idx" ON "Node"("mapId");
CREATE INDEX "Node_partId_idx" ON "Node"("partId");

-- Edge (plain structural connectors)
CREATE TABLE "Edge" (
    "id" TEXT NOT NULL,
    "mapId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "sourceNodeId" TEXT NOT NULL,
    "targetNodeId" TEXT NOT NULL,
    "sourceHandle" TEXT,
    "targetHandle" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Edge_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Edge_userId_idx" ON "Edge"("userId");
CREATE INDEX "Edge_mapId_idx" ON "Edge"("mapId");
CREATE INDEX "Edge_sourceNodeId_idx" ON "Edge"("sourceNodeId");
CREATE INDEX "Edge_targetNodeId_idx" ON "Edge"("targetNodeId");

-- Session (AI / guided onboarding container — not NextAuth)
CREATE TABLE "Session" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "mapId" TEXT,
    "nodeId" TEXT,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "ciphertext" TEXT NOT NULL,
    "iv" TEXT NOT NULL,
    "keyVersion" INTEGER NOT NULL DEFAULT 1,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Session_userId_idx" ON "Session"("userId");
CREATE INDEX "Session_mapId_idx" ON "Session"("mapId");
CREATE INDEX "Session_nodeId_idx" ON "Session"("nodeId");

-- Asset
CREATE TABLE "Asset" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "mapId" TEXT,
    "kind" "AssetKind" NOT NULL,
    "storageKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "wrappedFileKey" TEXT NOT NULL,
    "iv" TEXT NOT NULL,
    "keyVersion" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Asset_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Asset_userId_idx" ON "Asset"("userId");
CREATE INDEX "Asset_mapId_idx" ON "Asset"("mapId");

-- MapShare
CREATE TABLE "MapShare" (
    "id" TEXT NOT NULL,
    "mapId" TEXT NOT NULL,
    "ownerUserId" TEXT NOT NULL,
    "sharedWithUserId" TEXT,
    "shareTokenHash" TEXT,
    "role" "MapShareRole" NOT NULL,
    "wrappedMapKey" TEXT NOT NULL,
    "partsSnapshotCiphertext" TEXT,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MapShare_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "MapShare_mapId_idx" ON "MapShare"("mapId");
CREATE INDEX "MapShare_ownerUserId_idx" ON "MapShare"("ownerUserId");
CREATE INDEX "MapShare_sharedWithUserId_idx" ON "MapShare"("sharedWithUserId");
CREATE INDEX "MapShare_shareTokenHash_idx" ON "MapShare"("shareTokenHash");
CREATE UNIQUE INDEX "MapShare_mapId_sharedWithUserId_key" ON "MapShare"("mapId", "sharedWithUserId");

-- Foreign keys
ALTER TABLE "UserKey" ADD CONSTRAINT "UserKey_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Node" ADD CONSTRAINT "Node_mapId_fkey" FOREIGN KEY ("mapId") REFERENCES "Map"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Node" ADD CONSTRAINT "Node_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Node" ADD CONSTRAINT "Node_partId_fkey" FOREIGN KEY ("partId") REFERENCES "Part"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Edge" ADD CONSTRAINT "Edge_mapId_fkey" FOREIGN KEY ("mapId") REFERENCES "Map"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Edge" ADD CONSTRAINT "Edge_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Edge" ADD CONSTRAINT "Edge_sourceNodeId_fkey" FOREIGN KEY ("sourceNodeId") REFERENCES "Node"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Edge" ADD CONSTRAINT "Edge_targetNodeId_fkey" FOREIGN KEY ("targetNodeId") REFERENCES "Node"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "JournalEntry" ADD CONSTRAINT "JournalEntry_mapId_fkey" FOREIGN KEY ("mapId") REFERENCES "Map"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "JournalEntry" ADD CONSTRAINT "JournalEntry_partId_fkey" FOREIGN KEY ("partId") REFERENCES "Part"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Session" ADD CONSTRAINT "Session_mapId_fkey" FOREIGN KEY ("mapId") REFERENCES "Map"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Session" ADD CONSTRAINT "Session_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "Node"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Asset" ADD CONSTRAINT "Asset_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_mapId_fkey" FOREIGN KEY ("mapId") REFERENCES "Map"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "MapShare" ADD CONSTRAINT "MapShare_mapId_fkey" FOREIGN KEY ("mapId") REFERENCES "Map"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MapShare" ADD CONSTRAINT "MapShare_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MapShare" ADD CONSTRAINT "MapShare_sharedWithUserId_fkey" FOREIGN KEY ("sharedWithUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
