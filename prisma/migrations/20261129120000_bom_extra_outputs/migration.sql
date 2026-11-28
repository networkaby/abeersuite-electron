-- Owner, 2026-11-29: a BOM can make more than one product. The main output
-- stays on InvBom.outputProductId / outputQty; every further output is an
-- InvBomLine with isOutput = true (qty per the BOM's reference outputQty).
-- Existing lines are all materials, so the default false carries them as-is.
ALTER TABLE "InvBomLine" ADD COLUMN "isOutput" BOOLEAN NOT NULL DEFAULT false;
