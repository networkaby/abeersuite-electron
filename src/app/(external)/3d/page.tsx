import type { Metadata } from "next";
import { notFound } from "next/navigation";
import CartServerSync from "@/store/external/CartServerSync";
import Shop3DView from "@/modules/external/shop3d/Shop3DView";
import { loadShop3D } from "@/modules/external/shop3d/loadShop3D";

// Links lead here only when App Settings → 3D shop says "on" (shop3dOnShow). Search engines read the normal shop.
export const metadata: Metadata = { title: "3D shop", robots: { index: false, follow: false } };

// The switch (App Settings → 3D shop) is read on request; the product list is cached.
export const dynamic = "force-dynamic";

export default async function Shop3DPage({ searchParams }: { searchParams: Promise<{ product?: string | string[] }> }) {
    const data = await loadShop3D("web");
    if (!data) notFound();
    return (
        <>
            {/* The shop's header normally carries this; this page has no header. */}
            <CartServerSync />
            <Shop3DView data={data} start={(await searchParams).product} shopHref="/shop" cartHref="/shop/cart" loginHref="/login" accountHref="/portal" />
        </>
    );
}
