-- WhatsApp Broadcast: which marketing template a WhatsApp campaign sends, to
-- which saved audience, and whether app users are left out; and the Meta
-- category of a WhatsApp template (UTILITY | MARKETING). Existing rows keep
-- their meaning: campaigns are push, templates are UTILITY.
-- Own file: 20261208150000 was already applied to the local copy.
-- Release order: counters first, then d_office applies it.

-- AlterTable
ALTER TABLE "Campaign" ADD COLUMN "waTemplateKind" TEXT,
ADD COLUMN "audienceId" INTEGER,
ADD COLUMN "skipAppUsers" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "WhatsAppTemplate" ADD COLUMN "category" TEXT NOT NULL DEFAULT 'UTILITY';
