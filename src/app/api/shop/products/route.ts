import { loadStorefrontProducts, loadStorefrontProductsLive } from "@/shared/lib/shop/storefrontProducts";
import { NextResponse } from "next/server";
import { handleApiError } from "@/shared/lib/api";
import { SHOP_IDS_MAX } from "@/shared/lib/constants/paging";
import { toCardProduct } from "@/shared/lib/shop/productPublic";

/**
 * The storefront list. With `?ids=3,9,4` only those products' cards, in that order
 * (price and stock live, words from the saved copy) — what a cart, wishlist or
 * Recently viewed row asks for, so it never downloads the whole catalogue.
 * With `?about=3` that one product's description and specs, for the 3D shop's "More details".
 */
export async function GET(req: Request) {
    try {
        const params = new URL(req.url).searchParams, about = params.get("about"), idsParam = params.get("ids");
        if (about != null) {
            const product = (await loadStorefrontProducts()).find((p) => p.id === Number(about));
            if (!product) return NextResponse.json({ error: "Product not found" }, { status: 404 });
            return NextResponse.json({ text: product.description ?? "", specs: Object.entries(product.specs) });
        }
        if (idsParam != null) {
            const ids = idsParam.split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, SHOP_IDS_MAX);
            const byId = new Map((await loadStorefrontProductsLive()).map((p) => [p.id, p]));
            return NextResponse.json(ids.flatMap((id) => byId.get(id) ?? []).map(toCardProduct));
        }
        return NextResponse.json(await loadStorefrontProducts());
    } catch (e) {
        return handleApiError(e, "Failed to load products");
    }
}
