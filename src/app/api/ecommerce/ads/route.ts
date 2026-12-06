import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth, requireModuleAccess } from "@/shared/lib/auth/permissions";
import { validateRequest, handleApiError } from "@/shared/lib/api";
import type { ShopAd } from "@/shared/lib/shop/ads";
import { AdsChangedError, changeShopAds, readShopAdsSaved } from "@/shared/lib/shop/shopAdsStore";

// Owner-managed storefront ad inventory (Campaigns → Shop Ads) — the whole list is
// saved in one go, same as the home layout. Stored on OrgDefaults (id=1).
// Claude edits the same list one ad at a time (/api/agent/ads), so the page sends
// back the `version` it loaded: if the list moved since, the save is refused (409)
// and the page reloads, instead of quietly putting the old list back.

export async function GET() {
    const { response } = await requireAuth();
    if (response) return response;
    try {
        const { ads, version } = await readShopAdsSaved();
        return NextResponse.json({ ads, version });
    } catch (e) {
        return handleApiError(e, "Failed to load ads");
    }
}

// Ads loosely shaped on purpose — normalizeAds() is the real sanitizer. Zod only
// guards the outer shape so a garbled body never reaches it.
const putSchema = z.object({
    ads: z.array(z.record(z.string(), z.unknown())),
    version: z.string().min(1),
});

export async function PUT(req: Request) {
    const { response } = await requireModuleAccess("e-commerce");
    if (response) return response;
    const { data, error } = await validateRequest(req, putSchema);
    if (error) return error;
    try {
        const { ads, version } = await changeShopAds(() => ({ ads: data.ads as unknown as ShopAd[], result: null }), data.version);
        return NextResponse.json({ ads, version });
    } catch (e) {
        if (e instanceof AdsChangedError) return NextResponse.json({ error: e.message, code: "ADS_CHANGED" }, { status: 409 });
        return handleApiError(e, "Failed to save ads");
    }
}
