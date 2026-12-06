import { NextResponse } from "next/server";
import { handleApiError } from "@/shared/lib/api";
import { requireIncomingKey } from "@/modules/incoming/lib/incomingApi";
import { businessTodayIso } from "@/shared/lib/format/formatDate";
import { AD_KINDS, AD_PRODUCT_RULES, AD_SIZE_DEFS, AD_SPOT_DEFS, MAX_ADS_PER_PAGE } from "@/shared/lib/shop/ads";
import { AdsChangedError, readShopAdsSaved } from "@/shared/lib/shop/shopAdsStore";
import { AgentAdError, agentAdCatalogue, agentAdView, agentAdsMode, createAgentAd, newAgentAdSchema, zodMessage } from "@/modules/ecommerce/lib/agentAds";

/**
 * GET  /api/agent/ads[?q=] — for Claude (x-api-key = the Claude — Shop ads key on
 *      Settings → Incoming API): the ad mode, every size (pixels) and spot on the
 *      shop, the product rules, the shop's categories, products (the best deals,
 *      or up to 30 matches for `q` — name, brand, category or SKU) and every ad,
 *      each marked `mine` and with its `status` today. How to make a good ad lives
 *      in the shop-ad skill, not here.
 * POST /api/agent/ads — make an ad: { kind: "static" | "product", name, sizes?,
 *      priority?, startAt?, endAt?, category?, enabled?, eyebrow?, ctaLabel?,
 *      static: href, imageAlt — the artwork goes on next through ./{id}/image;
 *      product: rule, productId | sku, ruleCategory, maxPricePaise }.
 *      Answer: { mode, note, ad }.
 */

export async function GET(req: Request) {
    if (!(await requireIncomingKey(req, "SHOP_ADS"))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    try {
        const q = new URL(req.url).searchParams.get("q")?.trim() || null;
        const [mode, { ads }, catalogue] = await Promise.all([agentAdsMode(), readShopAdsSaved(), agentAdCatalogue(q)]);
        const today = businessTodayIso();
        return NextResponse.json({
            mode,
            note:
                (mode === "DRAFT" ? "Draft mode: your ads are saved switched off; staff check and turn them on." : "Live mode: send enabled: true to switch your own ad on.") +
                " Change or delete only your own ads (mine: true). Money is in paise (₹1 = 100).",
            today,
            sizes: AD_SIZE_DEFS.map((d) => ({ size: d.size, label: d.label, standard: d.standard, px: d.px, where: d.hint })),
            spots: AD_SPOT_DEFS,
            maxAdsPerPage: MAX_ADS_PER_PAGE,
            kinds: AD_KINDS,
            productRules: AD_PRODUCT_RULES,
            ...catalogue,
            ads: ads.map((a) => agentAdView(a, today)),
        });
    } catch (e) {
        return handleApiError(e, "Failed to load the ads");
    }
}

export async function POST(req: Request) {
    if (!(await requireIncomingKey(req, "SHOP_ADS"))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    const parsed = newAgentAdSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: zodMessage(parsed.error) }, { status: 400 });
    try {
        return NextResponse.json(await createAgentAd(parsed.data));
    } catch (e) {
        if (e instanceof AgentAdError) return NextResponse.json({ error: e.message }, { status: e.status });
        if (e instanceof AdsChangedError) return NextResponse.json({ error: "The ad list is busy — try again in a moment" }, { status: 409 });
        return handleApiError(e, "Failed to save the ad");
    }
}
