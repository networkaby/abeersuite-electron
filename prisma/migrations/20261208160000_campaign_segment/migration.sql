-- CampaignSegment: saved audiences for Campaigns → Segments. New table only,
-- nothing carried. Release order: counters first, then d_office applies it.
-- Unreleased together with 20261208150000_marketing_opt_out: fold the two into
-- one file before the release if neither has reached any database.

-- CreateTable
CREATE TABLE "CampaignSegment" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "rulesJson" JSONB NOT NULL DEFAULT '{}',
    "createdById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CampaignSegment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CampaignSegment_updatedAt_idx" ON "CampaignSegment"("updatedAt");
