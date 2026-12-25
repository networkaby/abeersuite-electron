"use client";

import type { ReactNode } from "react";
import { CreditCard, HandCoins, Loader2, Truck } from "lucide-react";
import CartPrice from "@/modules/external/shop/CartPrice";
import CheckoutCoupons from "@/modules/external/shop/CheckoutCoupons";
import type { ShopCheckout } from "@/modules/external/shop/useShopCheckout";
import { formatRupeesFromPaise } from "@/shared/lib/format/moneyInr";

/**
 * The parts of a checkout on a narrow screen: the customer app's steps and the bill
 * screen on the counter of the 3D shop draw the same ones. All rules stay in useShopCheckout.
 */

const choice = (on: boolean) =>
    `flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left ${on ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-border bg-background"}`;

export function CheckoutDelivery({ c }: { c: ShopCheckout }) {
    return (
        <section className="space-y-2">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
                <Truck className="size-4" /> Delivery
            </h2>
            {c.quoting ? (
                <p className="flex items-center gap-2 py-3 text-sm text-muted-foreground">
                    <Loader2 className="size-4 animate-spin" /> Finding delivery options…
                </p>
            ) : c.quoteError ? (
                <p className="text-sm text-destructive">{c.quoteError}</p>
            ) : (
                c.options
                    .filter((o) => !o.hidden)
                    .map((o) => (
                        <button key={o.optionId} type="button" onClick={() => c.setSelectedOptionId(o.optionId)} className={choice(o.optionId === c.selectedOptionId)}>
                            <span className="min-w-0 flex-1">
                                <span className="block text-[15px] font-medium">{o.label}</span>
                                {o.etaText && <span className="block text-xs text-muted-foreground">Arrives {o.etaText}</span>}
                                {o.kind === "STORE_PICKUP" && (
                                    <span className="block text-xs text-muted-foreground">{o.pickupNote || "Collect from our store — no delivery charge."}</span>
                                )}
                            </span>
                            <span className="shrink-0 text-sm font-semibold tabular-nums">
                                {o.amountPaise === 0 ? <span className="text-emerald-700">FREE</span> : formatRupeesFromPaise(o.amountPaise)}
                            </span>
                        </button>
                    ))
            )}
        </section>
    );
}

export function CheckoutPayment({ c }: { c: ShopCheckout }) {
    return (
        <section className="space-y-2">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
                <CreditCard className="size-4" /> Payment
            </h2>
            {c.podShown && (
                <button type="button" onClick={() => c.setPayChoice("cod")} className={choice(c.payChoice === "cod")}>
                    <HandCoins className="size-5 shrink-0" />
                    <span>
                        <span className="block text-[15px] font-medium">{c.pod?.displayName ?? "Pay on delivery"}</span>
                        <span className="block text-xs text-muted-foreground">Pay when your order arrives.</span>
                    </span>
                </button>
            )}
            {c.onlineGateways.map((g) => (
                <button key={g.provider} type="button" onClick={() => c.setPayChoice(g.provider)} className={choice(c.payChoice === g.provider)}>
                    <CreditCard className="size-5 shrink-0" />
                    <span>
                        <span className="block text-[15px] font-medium">{g.displayName}</span>
                        <span className="block text-xs text-muted-foreground">UPI, cards, net banking — on the next screen.</span>
                    </span>
                </button>
            ))}
            {!c.hasRail && <p className="text-sm text-muted-foreground">No payment method is available for this address.</p>}
        </section>
    );
}

/** Items, every saving, delivery and the total. */
export function CheckoutPrices({ c }: { c: ShopCheckout }) {
    return (
        <section className="space-y-2 rounded-xl border bg-background p-3 text-sm">
            <h2 className="text-base font-semibold">Price details</h2>
            <Row k="Items" v={<CartPrice paise={c.total} ready={c.priced} />} />
            {c.tierDiscount > 0 && <Row k={`Level discount${c.tierPreview?.tierLabel ? ` (${c.tierPreview.tierLabel})` : ""}`} v={`−${formatRupeesFromPaise(c.tierDiscount)}`} good />}
            {c.couponDiscount > 0 && <Row k={`Coupon (${c.tierPreview?.coupon?.code})`} v={`−${formatRupeesFromPaise(c.couponDiscount)}`} good />}
            {c.onTopDiscount > 0 && <Row k={`On top (${c.tierPreview?.onTop?.name})`} v={`−${formatRupeesFromPaise(c.onTopDiscount)}`} good />}
            {c.loyaltyDiscount > 0 && <Row k={`Points (${c.tierPreview?.loyalty?.redeemPoints})`} v={`−${formatRupeesFromPaise(c.loyaltyDiscount)}`} good />}
            {[c.tierPreview?.freeGrant, c.tierPreview?.moneyGrant].map((g) => g && (
                <Row key={g.code} k={`${g.productName}${g.freeQty > 1 ? ` × ${g.freeQty}` : ""} (gift)`} v="FREE" good />
            ))}
            <Row k={`Delivery${c.selected ? ` · ${c.selected.label}` : ""}`} v={c.shipping === 0 ? "FREE" : formatRupeesFromPaise(c.shipping)} />
            <div className="flex justify-between border-t pt-2 text-base font-semibold">
                <span>Total</span>
                <span className="tabular-nums"><CartPrice paise={c.grand} ready={c.priced} /></span>
            </div>
        </section>
    );
}

function Row({ k, v, good }: { k: string; v: ReactNode; good?: boolean }) {
    return (
        <div className={`flex justify-between gap-3 ${good ? "text-emerald-700" : ""}`}>
            <span className="min-w-0">{k}</span>
            <span className="shrink-0 tabular-nums">{v}</span>
        </div>
    );
}

/** Coupons and loyalty points — the same preview as the website (the server re-checks both). */
export function CheckoutSavings({ c }: { c: ShopCheckout }) {
    const loyalty = c.tierPreview?.loyalty;
    return (
        <section className="space-y-3 rounded-xl border bg-background p-3">
            <CheckoutCoupons c={c} />
            {loyalty && loyalty.balance > 0 && (
                <label className="flex items-center justify-between gap-3 text-sm">
                    <span>
                        Use my points
                        <span className="block text-xs text-muted-foreground">
                            {loyalty.balance} points · up to {c.maxRedeemablePts} on this order
                        </span>
                    </span>
                    <input
                        type="checkbox"
                        className="size-5 accent-primary"
                        checked={c.useMaxPoints}
                        disabled={c.maxRedeemablePts <= 0}
                        onChange={(e) => {
                            c.setUseMaxPoints(e.target.checked);
                            if (e.target.checked) {
                                c.setRedeemPts(0);
                                c.setRedeemDraft("");
                            }
                        }}
                    />
                </label>
            )}
            {c.requestedRedeemPts > 0 && loyalty?.redeemError && <p className="text-xs text-destructive">{loyalty.redeemError}</p>}
        </section>
    );
}
