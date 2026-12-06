import { unstable_cache } from "next/cache";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { normalizeTrackingCodes, type TrackingCodes } from "./trackingCodes";

/** Invalidated by the Tracking Codes save. */
export const TRACKING_CODES_TAG = "tracking-codes";

/**
 * Every shop page reads this, so it is cached — one DB read per 5 minutes (or
 * per save) instead of one per visitor. 5 minutes, not longer, because a save
 * on a counter drops only the counter's own cache: Vercel's copy picks the
 * change up when it expires. Same window as the storefront products and app
 * settings caches. Server-only.
 */
export const loadTrackingCodes = unstable_cache(
    async (): Promise<TrackingCodes> => {
        const od = await prisma.orgDefaults.findUnique({
            where: { id: 1 },
            select: { trackingCodesJson: true },
        });
        return normalizeTrackingCodes(od?.trackingCodesJson);
    },
    ["shop:tracking-codes"],
    { tags: [TRACKING_CODES_TAG], revalidate: 300 },
);
