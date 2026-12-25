import AppCart from "@/modules/external/shopApp/AppCart";
import { loadStorefrontProductsLive } from "@/shared/lib/shop/storefrontProducts";

// Rendered on request, never at build time: the build must not read the catalogue
// (on a schema release the build DB lacks the new columns). Product
// words and photos are saved 5 minutes; price and stock are read live.
export const dynamic = "force-dynamic";

/** The cart lives on the phone; the page brings the catalogue to price it. */
export default async function CustomerAppCartPage() {
    return <AppCart products={await loadStorefrontProductsLive()} />;
}
