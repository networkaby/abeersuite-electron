-- Owner, 2026-11-30: "Hide" replaces Unpublish. Hidden is one more shop
-- condition — a hidden Published product fails it, drops to Pending (off the
-- shop) and no re-check puts it back live. Who / when / an optional reason.
-- Nullable, no data to carry. Counters take this build before the d_office deploy.
ALTER TABLE "InvProduct" ADD COLUMN     "shopHiddenAt" TIMESTAMP(3),
ADD COLUMN     "shopHiddenBy" TEXT,
ADD COLUMN     "shopHiddenReason" TEXT;
