-- Campaigns → Automations: the rules (CampaignAutomation) and the sent-log
-- (CampaignAutomationSend) that stops a rule going twice to one customer for
-- one event. New tables only, nothing carried.
-- Own file: the WhatsApp Broadcast migration was still being edited by another session.
-- Release order: counters first, then d_office applies it.

-- CreateTable
CREATE TABLE "CampaignAutomation" (
    "key" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "channel" TEXT NOT NULL DEFAULT 'PUSH',
    "title" TEXT NOT NULL DEFAULT '',
    "body" TEXT NOT NULL DEFAULT '',
    "url" TEXT,
    "couponId" INTEGER,
    "waTemplateKind" TEXT,
    "updatedById" INTEGER,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CampaignAutomation_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "CampaignAutomationSend" (
    "id" SERIAL NOT NULL,
    "key" TEXT NOT NULL,
    "personId" INTEGER NOT NULL,
    "eventRef" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'SENDING',
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CampaignAutomationSend_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CampaignAutomationSend_key_personId_eventRef_key" ON "CampaignAutomationSend"("key", "personId", "eventRef");

-- CreateIndex
CREATE INDEX "CampaignAutomationSend_personId_createdAt_idx" ON "CampaignAutomationSend"("personId", "createdAt");

-- CreateIndex
CREATE INDEX "CampaignAutomationSend_createdAt_idx" ON "CampaignAutomationSend"("createdAt");
