-- Campaigns → Automations: Service / warranty due and Festival greeting.
-- A rule may be narrowed to a saved Audience; Festival greeting keeps the
-- festival list staff type in. New columns only, nothing carried.
-- Own file: 20261209100000_campaign_automation_steps is already applied (local copy).
-- Release order: counters first, then d_office applies it.

-- AlterTable
ALTER TABLE "CampaignAutomation" ADD COLUMN "audienceId" INTEGER,
ADD COLUMN "festivalsJson" JSONB NOT NULL DEFAULT '[]';
