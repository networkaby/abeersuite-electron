-- Where a pack side's four corners are in its photo, so the 3D shop can straighten it
-- (owner, 2026-12-25). Empty for every other photo. Goes out with 20261225120000.

-- AlterTable
ALTER TABLE "product_media" ADD COLUMN "corners" JSONB;
