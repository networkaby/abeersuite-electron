import AppSearch from "@/modules/external/shopApp/AppSearch";
import { loadStorefrontProductsCached, storefrontCategories } from "@/shared/lib/shop/storefrontProducts";

// Rendered on request, never at build time: the build must not read the catalogue
// (on a schema release the build DB lacks the new columns). The product list is
// still cached 5 minutes, so opening the app costs no extra database read.
export const dynamic = "force-dynamic";

/** Full-screen search: recent searches, then suggestions as the customer types. */
export default async function CustomerAppSearchPage() {
    const products = await loadStorefrontProductsCached();
    return (
        <AppSearch
            // Only what a suggestion shows — not the whole product.
            products={products.map((p) => ({ id: p.id, slug: p.slug, displayName: p.displayName, category: p.category, description: p.description }))}
            categories={storefrontCategories(products).map((c) => c.name)}
        />
    );
}
