import AppWishlist from "@/modules/external/shopApp/AppWishlist";
import { loadStorefrontProductsCached } from "@/shared/lib/shop/storefrontProducts";

// Rendered on request, never at build time: the build must not read the catalogue
// (on a schema release the build DB lacks the new columns). The product list is
// still cached 5 minutes, so opening the app costs no extra database read.
export const dynamic = "force-dynamic";

/** Saved products — the list lives on the phone; the page brings the catalogue. */
export default async function CustomerAppWishlistPage() {
    return <AppWishlist products={await loadStorefrontProductsCached()} />;
}
