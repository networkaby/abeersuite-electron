-- Customer birthday (day, month, optional year) for Campaigns → Automations →
-- Birthday coupon. New nullable columns only, nothing carried.
-- Person syncs to the counters — release order: counters first, then d_office applies it.

-- AlterTable
ALTER TABLE "Person" ADD COLUMN "birthDay" INTEGER,
ADD COLUMN "birthMonth" INTEGER,
ADD COLUMN "birthYear" INTEGER;

-- CreateIndex
CREATE INDEX "Person_birthMonth_birthDay_idx" ON "Person"("birthMonth", "birthDay");
