-- Cost methods: WEIGHTED_AVG, SIMPLE_AVG and MONTHLY_AVG retired (owner, 2026-12-12).
-- FIFO and LAST_INWARD stay; FIFO becomes the company default.
-- 1. Carry the data: every product and the company default on a retired method
--    moves to FIFO (live 2026-12-12: 3 products + OrgDefaults on WEIGHTED_AVG).
--    "updatedAt" is bumped so the counters pull the new value.
-- 2. Swap the enum for one with the two values left (Postgres cannot drop an
--    enum value in place).
-- Both tables sync to the counters — release order: counters first, then d_office
-- applies it. A counter replica keeps the old enum values (local-schema.sql cannot
-- DROP); harmless, nothing writes them any more.

-- Carry data
UPDATE "InvProduct" SET "costMethod" = 'FIFO', "updatedAt" = now()
 WHERE "costMethod" IN ('WEIGHTED_AVG', 'SIMPLE_AVG', 'MONTHLY_AVG');
UPDATE "OrgDefaults" SET "valuationMethod" = 'FIFO', "updatedAt" = now()
 WHERE "valuationMethod" IN ('WEIGHTED_AVG', 'SIMPLE_AVG', 'MONTHLY_AVG');

-- AlterEnum
CREATE TYPE "CostMethod_new" AS ENUM ('FIFO', 'LAST_INWARD');
ALTER TABLE "OrgDefaults" ALTER COLUMN "valuationMethod" DROP DEFAULT;
ALTER TABLE "InvProduct" ALTER COLUMN "costMethod" TYPE "CostMethod_new" USING ("costMethod"::text::"CostMethod_new");
ALTER TABLE "OrgDefaults" ALTER COLUMN "valuationMethod" TYPE "CostMethod_new" USING ("valuationMethod"::text::"CostMethod_new");
ALTER TYPE "CostMethod" RENAME TO "CostMethod_old";
ALTER TYPE "CostMethod_new" RENAME TO "CostMethod";
DROP TYPE "CostMethod_old";
ALTER TABLE "OrgDefaults" ALTER COLUMN "valuationMethod" SET DEFAULT 'FIFO';
