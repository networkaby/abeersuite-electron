"use client";

import { useMemo } from "react";
import AppProductRail from "@/modules/external/shopApp/AppProductRail";
import { useRecentlyViewedRaw } from "@/modules/external/shopApp/appDevicePrefs";
import { useShopProducts } from "@/modules/external/shop/useShopProducts";

/** "Recently viewed" — remembered on this phone; nothing shows until the customer has looked at something. */
export default function AppRecentlyViewed() {
    const raw = useRecentlyViewedRaw();
    const ids = useMemo(() => raw.split(",").filter(Boolean).map(Number), [raw]);
    const { byId } = useShopProducts(ids);
    const list = ids.flatMap((id) => byId.get(id) ?? []);
    if (list.length === 0) return null;
    return (
        <div className="bg-background py-3">
            <AppProductRail title="Recently viewed" products={list} />
        </div>
    );
}
