import AppProductList from "@/modules/external/shopApp/AppProductList";
import { SHOP_LIST_PART } from "@/shared/lib/constants/paging";
import { browseFacets, browseProducts, NO_FILTERS } from "@/shared/lib/shop/browse";
import { categoriesUnder } from "@/shared/lib/shop/catalogFilters";
import { loadStorefrontProductsLive } from "@/shared/lib/shop/storefrontProducts";

/** Search results and category lists — one screen; the page brings the first part, the phone asks for more. */
export default async function CustomerAppProductsPage({
    searchParams,
}: {
    searchParams: Promise<{ q?: string; category?: string }>;
}) {
    const [{ q = "", category = "" }, products] = await Promise.all([searchParams, loadStorefrontProductsLive()]);
    const categories = category ? categoriesUnder(products, category) : [];
    return (
        <AppProductList
            // Another search or category is another list: nothing of the last one stays.
            key={`${q}|${category}`}
            query={q}
            title={q ? `“${q}”` : category || "All products"}
            initialCategories={categories}
            facets={browseFacets(products, q)}
            first={browseProducts(products, { ...NO_FILTERS, q, sort: "relevance", categories }, 0, SHOP_LIST_PART)}
        />
    );
}
