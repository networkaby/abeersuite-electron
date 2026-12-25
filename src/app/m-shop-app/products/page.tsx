import AppProductList from "@/modules/external/shopApp/AppProductList";
import { loadStorefrontProductsLive } from "@/shared/lib/shop/storefrontProducts";

/** Search results and category lists — one screen, filtered on the phone. */
export default async function CustomerAppProductsPage({
    searchParams,
}: {
    searchParams: Promise<{ q?: string; category?: string }>;
}) {
    const [{ q, category }, products] = await Promise.all([searchParams, loadStorefrontProductsLive()]);
    return <AppProductList products={products} initialQuery={q ?? ""} initialCategory={category ?? null} />;
}
