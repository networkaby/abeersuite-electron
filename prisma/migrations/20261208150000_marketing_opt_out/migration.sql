-- MarketingOptOut: "no offers" per channel for WhatsApp, SMS and the customer
-- app (email keeps EmailOptOut). New table only, nothing carried.
-- Also CustomerFilter: saved segments and audiences for Campaigns → Audiences
-- (folded in before either reached a database).
-- Also pg_trgm + fuzzystrmatch: fuzzy word matching for the audience
-- "Mentioned" filter (printer ≈ priter, printr). Code falls back to plain
-- "contains" where they are missing.
-- Release order: counters first, then d_office applies it.

-- Extension
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS fuzzystrmatch;

-- CreateTable
CREATE TABLE "MarketingOptOut" (
    "channel" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "personId" INTEGER,
    "source" TEXT NOT NULL DEFAULT 'STAFF',
    "createdById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketingOptOut_pkey" PRIMARY KEY ("channel","key")
);

-- CreateIndex
CREATE INDEX "MarketingOptOut_personId_idx" ON "MarketingOptOut"("personId");

-- CreateTable
CREATE TABLE "CustomerFilter" (
    "id" SERIAL NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'AUDIENCE',
    "name" TEXT NOT NULL,
    "rulesJson" JSONB NOT NULL DEFAULT '{}',
    "createdById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CustomerFilter_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CustomerFilter_kind_name_idx" ON "CustomerFilter"("kind", "name");

-- CreateIndex
CREATE INDEX "CustomerFilter_updatedAt_idx" ON "CustomerFilter"("updatedAt");
