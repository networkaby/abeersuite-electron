import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { handleApiError } from "@/shared/lib/api";
import { adCandidateProducts, isAdLive } from "@/shared/lib/shop/ads";
import { loadShopAds } from "@/shared/lib/shop/loadShopAds";
import { loadStorefrontProductsLive } from "@/shared/lib/shop/storefrontProducts";
import { businessTodayIso } from "@/shared/lib/format/formatDate";

/**
 * Public: the ads that may show right now, for the client-rendered shop pages
 * (wishlist, cart) — the server-rendered ones load the pool directly.
 * `staff` tells the page whether `?adPreview=1` may draw placeholders: only a
 * signed-in office session, never a customer. With `?products=1` also the few products
 * a product ad could show, for a page that does not hold the catalogue (the cart).
 */
export async function GET(req: Request) {
    try {
        const [ads, session] = await Promise.all([loadShopAds(), auth()]);
        const todayIso = businessTodayIso();
        const live = ads.filter((a) => isAdLive(a, todayIso));
        const wanted = new URL(req.url).searchParams.has("products") && live.some((a) => a.kind === "product");
        const products = wanted
            ? adCandidateProducts({ ads: live, adSeed: Math.floor(Math.random() * 1_000_000), adPreview: false, todayIso }, await loadStorefrontProductsLive(), [])
            : [];
        return NextResponse.json(
            { ads: live, products, staff: Boolean(session?.user) },
            { headers: { "Cache-Control": "private, max-age=300" } },
        );
    } catch (e) {
        return handleApiError(e, "Failed to load ads");
    }
}
