"use client";

import Link from "next/link";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { preload, preloadModule } from "react-dom";
import type { Shop3DData } from "@/modules/external/shop3d/loadShop3D";
import CounterBill from "@/modules/external/shop3d/CounterBill";
import type { About3D, Bill3D, DeskAction3D, ScreenRect3D, Shop3DHandle, Shop3DModule } from "@/modules/external/shop3d/engine";
import { cameFromShop, savedPlace, savePlace, visitKey } from "@/modules/external/shop3d/visit";
import { townSoundsFolder, type TownSounds } from "@/modules/external/shop3d/townSounds";
import { cloudinaryThumb } from "@/shared/lib/cloudinaryImage";
import { SHOP_3D_FONTS, SHOP_3D_LIVE, SHOP_3D_LIVE_TEST_PORT, SHOP_3D_READ_PHOTO_PX, SHOP_3D_SHELF_PHOTO_PX, SHOP_3D_TINY_PHOTO_PX, shop3DAt, shop3DAtCounter } from "@/shared/lib/constants/shop3d";
import { formatRupeesFromPaise } from "@/shared/lib/format/moneyInr";
import { useShopCartStore, type CartLine } from "@/store/external/shopCartStore";

/** Pages around the 3D shop: the website's or the customer app's. */
export type Shop3DLinks = { shop: string; cart: string; login: string; account: string; /** The order's own number is added to it. */ order: string } & Record<DeskAction3D, string>;

const byProduct = (lines: CartLine[]) => Object.fromEntries(lines.map((l) => [l.productId, l.quantity]));

async function about(id: number): Promise<About3D> {
    const res = await fetch(`/api/shop/products?about=${id}`);
    if (!res.ok) throw new Error(`details of ${id}: ${res.status}`);
    return res.json();
}

/** Names from our server, the sounds themselves from beside the 3D files. */
async function townSounds(assets: string, of: string[]) {
    const res = await fetch(`/api/shop/town-sounds${of.length ? `?of=${[...of].sort().join()}` : ""}`);
    if (!res.ok) throw new Error(`town sounds: ${res.status}`);
    return { ...((await res.json()) as TownSounds), folder: townSoundsFolder(assets) };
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

/** A 3D build from this PC meets on this PC's live server, never on the customers' one. */
function liveServer(assets: string): string | undefined {
    const url = new URL(assets);
    return url.protocol === "http:" ? `ws://${url.hostname}:${SHOP_3D_LIVE_TEST_PORT}` : (SHOP_3D_LIVE ?? undefined);
}

/**
 * The 3D shop, full screen. The 3D code comes from its own versioned folder at run
 * time, so nothing of it is in the normal shop's download. The cart is the shop's.
 * Leaving returns to the page they came from; coming Back finds them at the same spot (visit.ts).
 */
export default function Shop3DView({ data, links, start }: { data: Shop3DData; links: Shop3DLinks; /** `?product=` as typed. */ start?: string | string[] }) {
    const host = useRef<HTMLDivElement>(null);
    const handle = useRef<Shop3DHandle | null>(null);
    const router = useRouter();
    const { data: session } = useSession();
    // Staff signed in at the counter are no customer: they get "Login" too.
    const signedIn = (session?.user as { kind?: string } | undefined)?.kind === "customer";
    const signedInNow = useRef(signedIn);
    const [state, setState] = useState<"loading" | "ready" | "failed">("loading");

    // The bill: worked out from the first visit to the counter on, so it costs nothing before.
    const [atCounter, setAtCounter] = useState(false);
    const [screen, setScreen] = useState<ScreenRect3D | null>(null);
    const known = useRef(false);
    const showBill = useCallback((bill: Bill3D | null) => {
        known.current = true;
        handle.current?.setBill(bill);
    }, []);

    // Fetched while they walk around, so Cart opens at once: the 3D view has no "opening" sign.
    useEffect(() => router.prefetch(links.cart), [router, links]);

    useEffect(() => {
        signedInNow.current = signedIn;
        handle.current?.setSignedIn(signedIn);
    }, [signedIn]);

    // Asked for together with the page, not after it: the door opens sooner on a slow line.
    preloadModule(`${data.assets}/shop3d.js`, { as: "script", crossOrigin: "anonymous" });
    for (const font of SHOP_3D_FONTS) preload(`${data.assets}/fonts/${font}.woff2`, { as: "font", type: "font/woff2", crossOrigin: "anonymous" });

    useEffect(() => {
        let gone = false;
        const visit = visitKey();
        const prices = new Map(data.products.map((p) => [p.id, p.price]));
        /** Before they come to the counter its screen adds up the shelf prices. */
        const roughBill = (lines: CartLine[]) => {
            if (known.current) return;
            const items = lines.reduce((n, l) => n + l.quantity, 0);
            const sum = formatRupeesFromPaise(Math.round(lines.reduce((n, l) => n + (prices.get(l.productId) ?? 0) * l.quantity, 0) * 100));
            handle.current?.setBill(items ? { rows: [[`Items (${items})`, sum]], total: sum } : null);
        };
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
                onDetails: (id) => router.push(data.links[id] ?? links.shop),
                about,
                signedIn: signedInNow.current,
                // After signing in they are back in the 3D shop, with this product in hand.
                onAccount: (id) => router.push(signedInNow.current ? links.account : `${links.login}?callbackUrl=${encodeURIComponent(shop3DAt(window.location.pathname, id))}`),
                onCart: () => router.push(links.cart),
                onScreen: setScreen,
                onCounter: () => setAtCounter(true),
                atCounter: new URLSearchParams(window.location.search).has("counter"),
                onDesk: (what) => router.push(links[what]),
                onExit: () => (cameFromShop() ? router.back() : router.push(links.shop)),
                live: liveServer(assets),
                sounds: (of) => townSounds(assets, of),
                resume: savedPlace(visit),
                start: Number(start) || null, // one we do not have starts at the door
            });
            roughBill(useShopCartStore.getState().lines);
            setState("ready");
        })().catch((e: unknown) => {
            console.error("[shop3d] not loaded", e);
            if (!gone) setState("failed");
        });
        const stop = useShopCartStore.subscribe((s) => {
            handle.current?.setCart(byProduct(s.lines));
            roughBill(s.lines);
        });
        return () => {
            gone = true;
            stop();
            window.removeEventListener("pagehide", remember);
            remember();
            handle.current?.destroy();
            handle.current = null;
        };
    }, [data, router, links, start]);

    return (
        <div className="fixed inset-0 z-50 bg-[#0c1020] text-white">
            <div ref={host} className="absolute inset-0" />
            {atCounter && (
                <CounterBill
                    at={screen}
                    signedIn={signedIn}
                    onBill={showBill}
                    onClose={() => handle.current?.closeScreen()}
                    onLogin={() => router.push(`${links.login}?callbackUrl=${encodeURIComponent(shop3DAtCounter(window.location.pathname))}`)}
                    onPlaced={(id) => router.push(`${links.order}/${id}`)}
                    cartHref={links.cart}
                />
            )}
            {state !== "ready" && (
                <div className="absolute inset-0 grid place-content-center gap-4 p-6 text-center">
                    <p role="status">{state === "loading" ? "Opening the 3D shop…" : "The 3D shop could not open."}</p>
                    <Link
                        href={links.shop}
                        onClick={(e) => {
                            if (!cameFromShop()) return;
                            e.preventDefault();
                            router.back();
                        }}
                        className="mx-auto inline-flex min-h-12 items-center rounded-lg bg-white px-5 font-semibold text-slate-900"
                    >
                        Exit 3D
                    </Link>
                </div>
            )}
        </div>
    );
}
