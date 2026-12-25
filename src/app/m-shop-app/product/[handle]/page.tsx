import { notFound } from "next/navigation";
import AppProductView from "@/modules/external/shopApp/AppProductView";
import { standsIn3D } from "@/modules/external/shop3d/loadShop3D";
import { loadStorefrontProductsLive } from "@/shared/lib/shop/storefrontProducts";
import { loadShopGroupIndex } from "@/shared/lib/shop/groupCategory";
import { similarProducts } from "@/shared/lib/shop/similarProducts";
import { buildBridgeRows } from "@/shared/lib/shop/productRelations";
import { buildCompatRows } from "@/shared/lib/shop/compatibility";
import { buildVariantOptions } from "@/shared/lib/shop/variants";
import { toCardProduct } from "@/shared/lib/shop/productPublic";
import { appProductPath } from "@/modules/external/shopApp/appPaths";

/**
 * The app's product page. The product comes out of the same list the customer
 * browses — words from the saved copy, price and stock live — so a product the
 * shop hides is not reachable here either.
 */
export default async function CustomerAppProductPage({ params }: { params: Promise<{ handle: string }> }) {
    const handle = decodeURIComponent((await params).handle);
    const [products, groupIndex] = await Promise.all([loadStorefrontProductsLive(), loadShopGroupIndex()]);
    const product = products.find((p) => p.slug === handle || String(p.id) === handle);
    if (!product) notFound();
    // The rows offer what can be bought now; the option buttons still show a sold-out variant.
    const ready = products.filter((p) => p.orderable);
    const similar = similarProducts(product, ready, groupIndex);
    const compat = buildCompatRows(product, ready);
    // Collection bridges to other groups — from the same list, no extra read.
    const bridges = buildBridgeRows(product, ready, similar.map((p) => p.id));
    const rows = [
        { title: "Made for this one", items: compat.forThis },
        { title: "For the same machine", items: compat.sameFamily },
        { title: "Works with these", items: compat.fits },
        { title: "Similar products", items: similar },
        ...bridges.map((b) => ({ title: `Goes with this · ${b.collection}`, items: b.items })),
    ].map((r) => ({ ...r, items: r.items.map(toCardProduct) }));
    return <AppProductView product={product} in3D={await standsIn3D(product, products)} rows={rows} variants={buildVariantOptions(product, products, appProductPath)} />;
}
