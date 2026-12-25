import { NextResponse } from "next/server";
import { handleApiError } from "@/shared/lib/api";
import { SHOP_LIST_PART } from "@/shared/lib/constants/paging";
import { browseProducts, readBrowseParams } from "@/shared/lib/shop/browse";
import { loadStorefrontProductsLive } from "@/shared/lib/shop/storefrontProducts";

/** One part of a shop list, from `offset` on: search, filters and sort cover every product (browse.ts). */
export async function GET(req: Request) {
    try {
        const sp = new URL(req.url).searchParams;
        const offset = Math.max(0, Math.trunc(Number(sp.get("offset")) || 0));
        return NextResponse.json(browseProducts(await loadStorefrontProductsLive(), readBrowseParams(sp), offset, SHOP_LIST_PART));
    } catch (e) {
        return handleApiError(e, "Failed to load products");
    }
}
