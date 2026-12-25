"use client";

import Link from "next/link";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { Shop3DData } from "@/modules/external/shop3d/loadShop3D";
import type { About3D, Shop3DHandle, Shop3DModule } from "@/modules/external/shop3d/engine";
import { cameFromShop, savedPlace, savePlace, visitKey } from "@/modules/external/shop3d/visit";
import { cloudinaryThumb } from "@/shared/lib/cloudinaryImage";
import { SHOP_3D_READ_PHOTO_PX, SHOP_3D_SHELF_PHOTO_PX, SHOP_3D_TINY_PHOTO_PX, shop3DAt } from "@/shared/lib/constants/shop3d";
import { useShopCartStore, type CartLine } from "@/store/external/shopCartStore";

const byProduct = (lines: CartLine[]) => Object.fromEntries(lines.map((l) => [l.productId, l.quantity]));

async function about(id: number): Promise<About3D> {
    const res = await fetch(`/api/shop/products?about=${id}`);
    if (!res.ok) throw new Error(`details of ${id}: ${res.status}`);
    return res.json();
}

const sized = (urls: string[] = []) => urls.map((url) => ({
    small: cloudinaryThumb(url, SHOP_3D_TINY_PHOTO_PX), medium: cloudinaryThumb(url, SHOP_3D_SHELF_PHOTO_PX), large: cloudinaryThumb(url, SHOP_3D_READ_PHOTO_PX),
}));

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
export default function Shop3DView({ data, shopHref, cartHref, loginHref, accountHref, start }: { data: Shop3DData; shopHref: string; cartHref: string; loginHref: string; accountHref: string; /** `?product=` as typed. */ start?: string | string[] }) {
    const host = useRef<HTMLDivElement>(null);
    const handle = useRef<Shop3DHandle | null>(null);
    const router = useRouter();
    const { data: session } = useSession();
    // Staff signed in at the counter are no customer: they get "Login" too.
    const signedIn = (session?.user as { kind?: string } | undefined)?.kind === "customer";
    const signedInNow = useRef(signedIn);
    const [state, setState] = useState<"loading" | "ready" | "failed">("loading");

    // Fetched while they walk around, so Cart opens at once: the 3D view has no "opening" sign.
    useEffect(() => router.prefetch(cartHref), [router, cartHref]);

    useEffect(() => {
        signedInNow.current = signedIn;
        handle.current?.setSignedIn(signedIn);
    }, [signedIn]);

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
                products: data.products.map((p) => ({ ...p, photos: sized(data.photos[p.id]) })),
                cart: byProduct(useShopCartStore.getState().lines),
                onAdd: (id) => useShopCartStore.getState().add(id, 1),
                onDetails: (id) => router.push(data.links[id] ?? shopHref),
                about,
                signedIn: signedInNow.current,
                // After signing in they are back in the 3D shop, with this product in hand.
                onAccount: (id) => router.push(signedInNow.current ? accountHref : `${loginHref}?callbackUrl=${encodeURIComponent(shop3DAt(window.location.pathname, id))}`),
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
    }, [data, router, shopHref, cartHref, loginHref, accountHref, start]);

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
