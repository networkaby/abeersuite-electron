-- SAC code on a service (Settings → Services), for the HSN Summary report.
-- New nullable column only, nothing carried.
-- pos_services syncs to the counters — release order: counters first, then d_office applies it.

-- AlterTable
ALTER TABLE "pos_services" ADD COLUMN "sacCode" TEXT;
