-- Touchup becomes a shop stage (owner, 2026-12-02): products needing Part 5
-- (photo touchup) before going to Draft / Part 4, e.g. Attention items after
-- adding a new photo. Its own file: Postgres cannot use an enum value in the
-- transaction that adds it.
ALTER TYPE "ShopStatus" ADD VALUE 'TOUCHUP' AFTER 'WAITING';
