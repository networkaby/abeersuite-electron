"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { Shop3DData } from "@/modules/external/shop3d/loadShop3D";
import type { Shop3DHandle, Shop3DModule } from "@/modules/external/shop3d/engine";
import { useShopCartStore, type CartLine } from "@/store/external/shopCartStore";

const byProduct = (lines: CartLine[]) => Object.fromEntries(lines.map((l) => [l.productId, l.quantity]));

/** Dev only: a phone on the shop Wi-Fi opens this PC by its address, where "localhost" would be the phone itself. */
function reachable(assets: string): string {
    if (process.env.NODE_ENV === "production") return assets;
    const url = new URL(assets);
    if (url.hostname === "localhost") url.hostname = window.location.hostname;
    return url.href;
}

/**
 * The 3D shop, full screen. The 3D code comes from its own versioned folder at run
 * time, so nothing of it is in the normal shop's download. The cart is the shop's.
 */
export default function Shop3DView({ data, shopHref, cartHref }: { data: Shop3DData; shopHref: string; cartHref: string }) {
    const host = useRef<HTMLDivElement>(null);
    const handle = useRef<Shop3DHandle | null>(null);
    const router = useRouter();
    const [state, setState] = useState<"loading" | "ready" | "failed">("loading");

    useEffect(() => {
        let gone = false;
        (async () => {
            const assets = reachable(data.assets);
            const { mount } = (await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ `${assets}/shop3d.js`)) as Shop3DModule;
            if (gone || !host.current) return;
            handle.current = mount(host.current, {
                assets,
                sections: data.sections,
                products: data.products,
                cart: byProduct(useShopCartStore.getState().lines),
                onAdd: (id) => useShopCartStore.getState().add(id, 1),
                onDetails: (id) => router.push(data.links[id] ?? shopHref),
                onCart: () => router.push(cartHref),
                onExit: () => router.push(shopHref),
            });
            setState("ready");
        })().catch((e: unknown) => {
            console.error("[shop3d] not loaded", e);
            if (!gone) setState("failed");
        });
        const stop = useShopCartStore.subscribe((s) => handle.current?.setCart(byProduct(s.lines)));
        return () => {
            gone = true;
            stop();
            handle.current?.destroy();
            handle.current = null;
        };
    }, [data, router, shopHref, cartHref]);

    return (
        <div className="fixed inset-0 z-[60] bg-[#0c1020] text-white">
            <div ref={host} className="absolute inset-0" />
            {state !== "ready" && (
                <div className="absolute inset-0 grid place-content-center gap-4 p-6 text-center">
                    <p role="status">{state === "loading" ? "Opening the 3D shop…" : "The 3D shop could not open. Please use the normal shop."}</p>
                    <Link href={shopHref} className="mx-auto inline-flex min-h-12 items-center rounded-lg bg-white px-5 font-semibold text-slate-900">
                        Normal shop
                    </Link>
                </div>
            )}
        </div>
    );
}
