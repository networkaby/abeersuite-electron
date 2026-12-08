-- PostShare.remoteId: the platform's own id of what went up (Facebook post /
-- video id, Google localPost name, Instagram media id), so Compose → Posts →
-- Delete can take it down again. Nullable; old rows and by-hand shares stay null.
-- Release order: counters first, then d_office applies it.

-- AlterTable
ALTER TABLE "PostShare" ADD COLUMN     "remoteId" TEXT;
