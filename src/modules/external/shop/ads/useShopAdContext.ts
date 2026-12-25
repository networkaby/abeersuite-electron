"use client";

import { useEffect, useState } from "react";
import axios from "axios";
import { businessTodayIso } from "@/shared/lib/format/formatDate";
import type { ShopAd, ShopAdContext } from "@/shared/lib/shop/ads";
import type { ShopProductPublic } from "@/shared/lib/shop/productPublic";

type FetchedAdContext = ShopAdContext & { products: ShopProductPublic[] };

/**
 * Client-rendered shop pages (wishlist, cart) fetch their ad pool after mount —
 * the server-rendered ones get it as a prop from `loadShopAdContext`. `null`
 * until it arrives; the page simply shows no ads meanwhile. `withProducts` also brings
 * the few products a product ad could show, for a page without the catalogue.
 */
export function useShopAdContext(withProducts = false): FetchedAdContext | null {
    const [ctx, setCtx] = useState<FetchedAdContext | null>(null);
    useEffect(() => {
        const wantPreview = new URLSearchParams(window.location.search).get("adPreview") === "1";
        axios
            .get<{ ads: ShopAd[]; products: ShopProductPublic[]; staff: boolean }>(withProducts ? "/api/shop/ads?products=1" : "/api/shop/ads")
            .then((r) =>
                setCtx({
                    ads: r.data.ads,
                    products: r.data.products,
                    adSeed: Math.floor(Math.random() * 1_000_000),
                    adPreview: wantPreview && r.data.staff,
                    todayIso: businessTodayIso(),
                }),
            )
            .catch(() => setCtx({ ads: [], products: [], adSeed: 0, adPreview: false, todayIso: businessTodayIso() }));
    }, [withProducts]);
    return ctx;
}
