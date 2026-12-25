import AppSearch from "@/modules/external/shopApp/AppSearch";
import { loadStorefrontProductsLive, storefrontCategories } from "@/shared/lib/shop/storefrontProducts";

// Rendered on request, never at build time: the build must not read the catalogue
// (on a schema release the build DB lacks the new columns). Product
// words and photos are saved 5 minutes; price and stock are read live.
export const dynamic = "force-dynamic";

/** Full-screen search: recent searches, then suggestions as the customer types. */
export default async function CustomerAppSearchPage() {
    const products = await loadStorefrontProductsLive();
    return (
        <AppSearch
            // Only what a suggestion shows — not the whole product.
            products={products.map((p) => ({ id: p.id, slug: p.slug, displayName: p.displayName, category: p.category, description: p.description }))}
            categories={storefrontCategories(products).map((c) => c.name)}
        />
    );
}
