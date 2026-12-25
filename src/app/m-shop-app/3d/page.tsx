import { notFound } from "next/navigation";
import { APP } from "@/modules/external/shopApp/appPaths";
import Shop3DView from "@/modules/external/shop3d/Shop3DView";
import { loadShop3D } from "@/modules/external/shop3d/loadShop3D";

// The switch (App Settings → 3D shop) is read on request; the product list is cached.
export const dynamic = "force-dynamic";

/** The 3D shop inside the customer app — buttons lead here only when App Settings → 3D shop says "on". */
export default async function CustomerApp3DPage({ searchParams }: { searchParams: Promise<{ product?: string | string[] }> }) {
    const data = await loadShop3D("app");
    if (!data) notFound();
    return <Shop3DView data={data} start={(await searchParams).product} shopHref={APP} cartHref={`${APP}/cart`} loginHref={`${APP}/login`} accountHref={`${APP}/account`} />;
}
