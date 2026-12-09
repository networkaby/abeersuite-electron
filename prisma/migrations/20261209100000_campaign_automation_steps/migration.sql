-- Campaigns → Automations: several messages per rule (steps), like due
-- reminders. Each existing rule's message moves to its step 1; the sent-log
-- gets the step so every step goes once per customer per event.
-- Own file: 20261208200000_campaign_automation is already applied (local copy).
-- Release order: counters first, then d_office applies it.

-- CreateTable
CREATE TABLE "CampaignAutomationStep" (
    "id" SERIAL NOT NULL,
    "key" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "afterHours" INTEGER NOT NULL DEFAULT 0,
    "channel" TEXT NOT NULL DEFAULT 'PUSH',
    "title" TEXT NOT NULL DEFAULT '',
    "body" TEXT NOT NULL DEFAULT '',
    "url" TEXT,
    "couponId" INTEGER,
    "waTemplateKind" TEXT,
    "emailTemplateKind" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CampaignAutomationStep_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CampaignAutomationStep_key_sortOrder_idx" ON "CampaignAutomationStep"("key", "sortOrder");

-- Carry each rule's message over as its step 1 (review request: the day after the bill).
INSERT INTO "CampaignAutomationStep" ("key", "sortOrder", "afterHours", "channel", "title", "body", "url", "couponId", "waTemplateKind", "updatedAt")
SELECT "key", 0, CASE WHEN "key" = 'REVIEW_REQUEST' THEN 24 ELSE 0 END, "channel", "title", "body", "url", "couponId", "waTemplateKind", CURRENT_TIMESTAMP
FROM "CampaignAutomation";

-- AlterTable
ALTER TABLE "CampaignAutomationSend" ADD COLUMN "stepId" INTEGER NOT NULL DEFAULT 0;

-- Sends so far belong to the rule's step 1.
UPDATE "CampaignAutomationSend" s SET "stepId" = st."id"
FROM "CampaignAutomationStep" st WHERE st."key" = s."key";

-- DropIndex
DROP INDEX "CampaignAutomationSend_key_personId_eventRef_key";

-- CreateIndex
CREATE UNIQUE INDEX "CampaignAutomationSend_key_personId_eventRef_stepId_key" ON "CampaignAutomationSend"("key", "personId", "eventRef", "stepId");

-- AlterTable (the message now lives on the steps)
ALTER TABLE "CampaignAutomation" DROP COLUMN "channel",
DROP COLUMN "title",
DROP COLUMN "body",
DROP COLUMN "url",
DROP COLUMN "couponId",
DROP COLUMN "waTemplateKind";
