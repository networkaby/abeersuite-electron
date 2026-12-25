import { NextResponse } from "next/server";
import { handleApiError } from "@/shared/lib/api";
import { COMPANY_DETAILS } from "@/shared/lib/constants/companyDetails";
import { loadStorefrontProductsLive, pickDeals } from "@/shared/lib/shop/storefrontProducts";
import { forCatalogue } from "@/shared/lib/shop/browse";
import { productPath } from "@/shared/lib/shop/productPublic";
import { SHOP_3D_PATH } from "@/shared/lib/constants/shop3d";
import { shop3dOnShow } from "@/modules/external/shop3d/shop3dOnShow";

/**
 * Read-only feed for the company site (networkservice.in, a separate repo): the
 * business details, today's deals, and the 3D shop's address while customers may
 * see it (`walkInUrl`, else null), so none is typed twice. Anonymous and
 * public — it returns only what the storefront already shows. The CDN holds
 * the answer, so the company site's visitors cost no database reads.
 */
export async function GET() {
    try {
        const [products, show3D] = await Promise.all([loadStorefrontProductsLive(), shop3dOnShow()]);
        const deals = pickDeals(forCatalogue(products), 6).map((p) => ({
            name: p.displayName,
            url: `${COMPANY_DETAILS.sites.shop}${productPath(p)}`,
            imageUrl: p.galleryUrls[0] ?? p.imageUrl,
            pricePaise: p.pricePaise,
            mrpPaise: p.mrpPaise,
        }));
        const { brandName, contact, address, hours, openingHours, sites } = COMPANY_DETAILS;
        return NextResponse.json(
            { business: { brandName, contact, address, hours, openingHours, sites }, deals, walkInUrl: show3D ? `${sites.shop}${SHOP_3D_PATH}` : null },
            { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=3600" } },
        );
    } catch (e) {
        return handleApiError(e, "Failed to load site info");
    }
}
