"use client";

import { useEffect, useMemo, useState } from "react";
import { SHOP_IDS_MAX } from "@/shared/lib/constants/paging";
import type { ShopCardProduct } from "@/shared/lib/shop/productPublic";

async function fetchCards(ids: number[]): Promise<ShopCardProduct[]> {
    const parts: number[][] = [];
    for (let i = 0; i < ids.length; i += SHOP_IDS_MAX) parts.push(ids.slice(i, i + SHOP_IDS_MAX));
    const answers = await Promise.all(
        parts.map(async (part) => {
            const r = await fetch(`/api/shop/products?ids=${part.join(",")}`);
            if (!r.ok) throw new Error(String(r.status));
            return (await r.json()) as ShopCardProduct[];
        })
    );
    return answers.flat();
}

/**
 * Only the products this phone asks for (its cart, wishlist, history), price and stock
 * live. `byId` has null for one the shop no longer sells and nothing for one still on
 * its way, so a screen never calls a loading product "no longer sold".
 */
export function useShopProducts(ids: number[]) {
    const [byId, setById] = useState<ReadonlyMap<number, ShopCardProduct | null>>(new Map());
    const [failed, setFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const missing = useMemo(() => [...new Set(ids)].filter((id) => !byId.has(id)).join(","), [ids, byId]);

    useEffect(() => {
        if (!missing) return;
        let live = true;
        const wanted = missing.split(",").map(Number);
        fetchCards(wanted)
            .then((found) => {
                if (!live) return;
                const got = new Map(found.map((p) => [p.id, p]));
                setFailed(false);
                setById((was) => new Map([...was, ...wanted.map((id) => [id, got.get(id) ?? null] as const)]));
            })
            .catch(() => live && setFailed(true));
        return () => {
            live = false;
        };
    }, [missing, attempt]);

    return {
        byId,
        loading: missing !== "" && !failed,
        /** Every asked product is answered, so a total may be shown. */
        ready: missing === "",
        failed: missing !== "" && failed,
        retry: () => {
            setFailed(false);
            setAttempt((n) => n + 1);
        },
    };
}
