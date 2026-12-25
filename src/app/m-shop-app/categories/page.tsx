import AppTopBar from "@/modules/external/shopApp/AppTopBar";
import AppCategoryGrid from "@/modules/external/shopApp/AppCategoryGrid";
import WalkInBanner from "@/modules/external/shop3d/WalkInBanner";
import { shop3dOnShow } from "@/modules/external/shop3d/shop3dOnShow";
import { APP } from "@/modules/external/shopApp/appPaths";
import { loadStorefrontProductsLive, storefrontCategories } from "@/shared/lib/shop/storefrontProducts";

// Rendered on request, never at build time: the build must not read the catalogue
// (on a schema release the build DB lacks the new columns). Product
// words and photos are saved 5 minutes; price and stock are read live.
export const dynamic = "force-dynamic";

/** Every category with something in it, biggest first. */
export default async function CustomerAppCategoriesPage() {
    const [products, walkIn] = await Promise.all([loadStorefrontProductsLive(), shop3dOnShow()]);
    const categories = storefrontCategories(products);
    return (
        <>
            <AppTopBar title="Categories" />
            <main className="py-4">
                {walkIn && (
                    <div className="px-3 pb-4">
                        <WalkInBanner href={`${APP}/3d`} />
                    </div>
                )}
                {categories.length > 0 ? (
                    <AppCategoryGrid categories={categories} />
                ) : (
                    <p className="px-4 py-10 text-center text-sm text-muted-foreground">Nothing in the shop yet.</p>
                )}
            </main>
        </>
    );
}
