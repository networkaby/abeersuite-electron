import { notFound } from "next/navigation";
import { APP } from "@/modules/external/shopApp/appPaths";
import Shop3DView from "@/modules/external/shop3d/Shop3DView";
import { loadShop3D } from "@/modules/external/shop3d/loadShop3D";

// The switch (App Settings → 3D shop) is read on request; the product list is cached.
export const dynamic = "force-dynamic";

/** The 3D shop inside the customer app — hidden trial, no button leads here yet. */
export default async function CustomerApp3DPage() {
    const data = await loadShop3D("app");
    if (!data) notFound();
    return <Shop3DView data={data} shopHref={APP} cartHref={`${APP}/cart`} />;
}
