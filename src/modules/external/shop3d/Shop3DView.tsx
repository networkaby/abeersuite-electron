"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { Shop3DData } from "@/modules/external/shop3d/loadShop3D";
import type { Shop3DHandle, Shop3DModule } from "@/modules/external/shop3d/engine";
import { cameFromShop, savedPlace, savePlace, visitKey } from "@/modules/external/shop3d/visit";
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
 * Leaving returns to the page they came from; coming Back finds them at the same spot (visit.ts).
 */
export default function Shop3DView({ data, shopHref, cartHref, start }: { data: Shop3DData; shopHref: string; cartHref: string; /** `?product=` as typed. */ start?: string | string[] }) {
    const host = useRef<HTMLDivElement>(null);
    const handle = useRef<Shop3DHandle | null>(null);
    const router = useRouter();
    const [state, setState] = useState<"loading" | "ready" | "failed">("loading");

    // Fetched while they walk around, so Cart opens at once: the 3D view has no "opening" sign.
    useEffect(() => router.prefetch(cartHref), [router, cartHref]);

    useEffect(() => {
        let gone = false;
        const visit = visitKey();
        const remember = () => savePlace(visit, handle.current?.place() ?? null);
        window.addEventListener("pagehide", remember); // a full reload, or a page outside the shop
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
                onExit: () => (cameFromShop() ? router.back() : router.push(shopHref)),
                resume: savedPlace(visit),
                start: Number(start) || null, // one we do not have starts at the door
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
            window.removeEventListener("pagehide", remember);
            remember();
            handle.current?.destroy();
            handle.current = null;
        };
    }, [data, router, shopHref, cartHref, start]);

    return (
        <div className="fixed inset-0 z-[60] bg-[#0c1020] text-white">
            <div ref={host} className="absolute inset-0" />
            {state !== "ready" && (
                <div className="absolute inset-0 grid place-content-center gap-4 p-6 text-center">
                    <p role="status">{state === "loading" ? "Opening the 3D shop…" : "The 3D shop could not open."}</p>
                    <Link
                        href={shopHref}
                        onClick={(e) => {
                            if (!cameFromShop()) return;
                            e.preventDefault();
                            router.back();
                        }}
                        className="mx-auto inline-flex min-h-12 items-center rounded-lg bg-white px-5 font-semibold text-slate-900"
                    >
                        Back to old version
                    </Link>
                </div>
            )}
        </div>
    );
}
