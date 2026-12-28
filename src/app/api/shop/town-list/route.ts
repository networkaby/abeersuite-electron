import { NextResponse } from "next/server";
import { loadShop3D } from "@/modules/external/shop3d/loadShop3D";
import { handleApiError } from "@/shared/lib/api";
import { cloudinaryThumb } from "@/shared/lib/cloudinaryImage";
import { SHOP_3D_READ_PHOTO_PX, SHOP_3D_SHELF_PHOTO_PX, SHOP_3D_TINY_PHOTO_PX } from "@/shared/lib/constants/shop3d";
import { loadStorefrontProducts } from "@/shared/lib/shop/storefrontProducts";

/** Sized here: the town's website does not know our photo addresses. */
const otherPhotos = (urls: string[] = []) => urls.map((url) => ({
    small: cloudinaryThumb(url, SHOP_3D_TINY_PHOTO_PX), medium: cloudinaryThumb(url, SHOP_3D_SHELF_PHOTO_PX), large: cloudinaryThumb(url, SHOP_3D_READ_PHOTO_PX),
}));

/**
 * Public: what stands in our 3D shop, for the town's own website (`abhayapuri-3d/scripts/site.mjs`).
 * That site keeps a saved copy, so its visitors never ask us. Only what the shop pages show too; cached lists.
 */
export async function GET() {
    try {
        const [shop, all] = await Promise.all([loadShop3D("web"), loadStorefrontProducts()]);
        if (!shop) return NextResponse.json({ error: "Nothing to show" }, { status: 404 });
        const { sections, products, photos, links } = shop, shown = new Set(products.map((p) => p.id));
        const about = Object.fromEntries(all.filter((p) => shown.has(p.id)).map((p) => [p.id, { text: p.description ?? "", specs: Object.entries(p.specs) }]));
        return NextResponse.json({ sections, products: products.map((p) => ({ ...p, photos: otherPhotos(photos[p.id]) })), links, about }, { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=3600" } });
    } catch (e) {
        return handleApiError(e, "Failed to list the 3D shop");
    }
}
