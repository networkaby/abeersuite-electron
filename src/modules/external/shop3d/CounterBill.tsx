"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Minus, Plus, X } from "lucide-react";
import PortalProfileSwitch from "@/modules/external/portal/PortalProfileSwitch";
import CartPrice, { CartPriceFailed } from "@/modules/external/shop/CartPrice";
import CheckoutAddressPicker from "@/modules/external/shop/CheckoutAddressPicker";
import { CheckoutDelivery, CheckoutPayment, CheckoutPrices, CheckoutSavings } from "@/modules/external/shop/CheckoutParts";
import ShopRemoteImage from "@/modules/external/shop/ShopRemoteImage";
import { useShopCheckout } from "@/modules/external/shop/useShopCheckout";
import type { Bill3D, ScreenRect3D } from "@/modules/external/shop3d/engine";
import AddressForm from "@/shared/components/address/AddressForm";
import { formatRupeesFromPaise } from "@/shared/lib/format/moneyInr";
import { useShopCartStore } from "@/store/external/shopCartStore";

/** A phone held sideways has a narrow counter screen: the bill keeps this width. */
const MIN_WIDTH = 380;

/**
 * The bill on the quick counter's screen in the 3D shop: check the items, discount and
 * delivery charge, then order. It lies exactly over the 3D screen (`at`, null = they
 * stand further off). The rules are the normal checkout's (useShopCheckout); it stays
 * mounted once seen, so a typed address survives stepping back.
 */
export default function CounterBill({ at, signedIn, onBill, onClose, onLogin, onPlaced, cartHref }: {
    at: ScreenRect3D | null;
    signedIn: boolean;
    /** What the screen shows from afar. */
    onBill: (bill: Bill3D | null) => void;
    onClose: () => void;
    onLogin: () => void;
    onPlaced: (orderId: number) => void;
    cartHref: string;
}) {
    const [placed, setPlaced] = useState(false);
    const c = useShopCheckout({
        onPlaced: (id) => {
            setPlaced(true); // the cart is empty now: do not say so while the order opens
            onPlaced(id);
        },
    });
    const setQty = useShopCartStore((s) => s.setQty);
    const remove = useShopCartStore((s) => s.remove);
    const count = c.lines.reduce((n, l) => n + l.quantity, 0);
    // undefined = still on its way, null = no longer sold.
    const rows = c.lines.map((line) => ({ line, product: c.byId.get(line.productId) }));
    const blocked = rows.some((r) => r.product === null || r.product?.orderable === false);

    const saved = c.tierDiscount + c.couponDiscount + c.onTopDiscount + c.loyaltyDiscount;
    const bill = useMemo<Bill3D | null>(() => {
        if (!count || !c.priced) return null;
        const lines: Bill3D["rows"] = [[`Items (${count})`, formatRupeesFromPaise(c.total)]];
        if (saved > 0) lines.push(["Discount", `−${formatRupeesFromPaise(saved)}`, true]);
        lines.push(["Delivery", c.selected ? (c.shipping ? formatRupeesFromPaise(c.shipping) : "Free") : signedIn ? "Add address" : "After login", c.selected ? !c.shipping : false]);
        return { rows: lines, total: formatRupeesFromPaise(c.grand) };
    }, [count, c.priced, c.total, saved, c.selected, c.shipping, signedIn, c.grand]);
    useEffect(() => {
        if (!count || bill) onBill(bill); // prices on their way: the old bill stays up
    }, [count, bill, onBill]);

    const width = at ? Math.max(at.width, Math.min(MIN_WIDTH, window.innerWidth - 16)) : 0;
    return (
        <section
            aria-label="Your bill"
            hidden={!at}
            style={at ? { left: at.left + at.width / 2 - width / 2, top: at.top, width, height: at.height } : undefined}
            className={`absolute flex-col overflow-hidden rounded-sm bg-background text-foreground ${at ? "flex" : "hidden"}`}
        >
            <header className="flex items-center justify-between bg-[#0a2bd0] py-1.5 pl-4 pr-1.5 text-white">
                <h2 className="text-lg font-bold">Your bill</h2>
                <button type="button" onClick={onClose} aria-label="Step back from the counter" className="flex size-11 items-center justify-center rounded-lg bg-white/15 active:bg-white/25">
                    <X className="size-5" />
                </button>
            </header>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-3">
                {count === 0 && <p role="status" className="py-10 text-center">{placed ? "Order placed. Opening your order…" : "Your cart is empty. Pick products from the shelves."}</p>}
                {count > 0 && (
                    <>
                        <ul className="divide-y">
                            {rows.map(({ line, product: p }) => (
                                <li key={line.productId} className="flex items-center gap-2 py-2 text-sm">
                                    <span className="relative size-11 shrink-0 overflow-hidden rounded border bg-white">
                                        {p && <ShopRemoteImage src={p.galleryUrls[0] ?? p.imageUrl} alt="" fill sizes="44px" frame="square" className="object-contain" />}
                                    </span>
                                    <span className="min-w-0 flex-1">
                                        <span className="line-clamp-2">{p === null ? "This item is no longer sold" : (p?.displayName ?? "…")}</span>
                                        {p && !p.orderable && <span className="text-xs text-destructive">Out of stock</span>}
                                    </span>
                                    {p?.orderable ? (
                                        <span className="flex shrink-0 items-center rounded-full border">
                                            <button type="button" aria-label="One less" onClick={() => setQty(line.productId, line.quantity - 1)} className="flex size-9 items-center justify-center">
                                                <Minus className="size-4" />
                                            </button>
                                            <span className="min-w-5 text-center tabular-nums">{line.quantity}</span>
                                            <button type="button" aria-label="One more" onClick={() => setQty(line.productId, Math.min(99, line.quantity + 1))} className="flex size-9 items-center justify-center">
                                                <Plus className="size-4" />
                                            </button>
                                        </span>
                                    ) : p !== undefined ? (
                                        <button type="button" onClick={() => remove(line.productId)} className="h-9 shrink-0 px-2 font-medium text-destructive">Remove</button>
                                    ) : null}
                                    {p?.orderable && <span className="w-16 shrink-0 text-right font-semibold tabular-nums">{formatRupeesFromPaise(p.pricePaise * line.quantity)}</span>}
                                </li>
                            ))}
                        </ul>
                        {signedIn ? (
                            <>
                                <div className="flex items-center justify-between gap-3">
                                    <p className="text-sm font-medium">Bill to</p>
                                    <PortalProfileSwitch />
                                </div>
                                <CheckoutAddressPicker c={c} />
                                {c.addressOpen && (
                                    <section className="rounded-xl border p-3">
                                        <AddressForm value={c.address} onChange={c.setAddress} showRecipient showLabelChips={false} />
                                    </section>
                                )}
                                {c.pincodeValid && <CheckoutDelivery c={c} />}
                                {c.pincodeValid && <CheckoutPayment c={c} />}
                                <CheckoutSavings c={c} />
                                <CheckoutPrices c={c} />
                            </>
                        ) : (
                            <div className="space-y-2 rounded-xl border p-3 text-sm">
                                <p className="flex justify-between text-base font-semibold">
                                    <span>Items ({count})</span>
                                    <span className="tabular-nums"><CartPrice paise={c.total} ready={c.priced} /></span>
                                </p>
                                <p className="text-muted-foreground">Login to see your discount and the delivery charge to your address.</p>
                            </div>
                        )}
                        {c.pricesFailed && <CartPriceFailed onRetry={c.retryPrices} />}
                    </>
                )}
            </div>

            <footer className="space-y-1 border-t px-3 pb-1 pt-2">
                {c.error && <p role="alert" className="text-sm text-destructive">{c.error}</p>}
                {count > 0 && (
                    <button
                        type="button"
                        /* quoting: quantity changes right here, so wait for the new delivery charge */
                        disabled={signedIn && (!c.canPlace || c.quoting || blocked)}
                        onClick={() => (signedIn ? void c.submit() : onLogin())}
                        className="h-12 w-full rounded-xl bg-[#c2410c] font-semibold text-white disabled:opacity-50"
                    >
                        {!signedIn ? "Login to order" : c.loading ? "Placing order…" : c.isCod ? "Place order" : "Place order & pay"}
                        {signedIn && c.priced && c.selected && !c.quoting && !c.loading && ` · ${formatRupeesFromPaise(c.grand)}`}
                    </button>
                )}
                <Link href={cartHref} className="flex h-10 items-center justify-center text-sm font-medium text-primary">
                    Checkout in old version
                </Link>
            </footer>
        </section>
    );
}
