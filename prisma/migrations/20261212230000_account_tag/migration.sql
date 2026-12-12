-- Ledger Tag: a system name ("Freight Charges*", "Round Off*" …) a ledger answers to,
-- whatever it is called. Posting finds a system ledger by name OR tag, no fallback.
-- New nullable column + unique index only, nothing carried.
-- Account syncs to the counters — release order: counters first, then d_office applies it.

-- AlterTable
ALTER TABLE "Account" ADD COLUMN "tag" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Account_tag_key" ON "Account"("tag");
