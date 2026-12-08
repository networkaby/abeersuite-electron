-- Newsletter (Campaign channel EMAIL): the shop products shown as cards under
-- the text, in order. Own file: 20261208170000 was already applied locally.
-- Release order: counters first, then d_office applies it.

-- AlterTable
ALTER TABLE "Campaign" ADD COLUMN "productIds" INTEGER[] DEFAULT ARRAY[]::INTEGER[];
