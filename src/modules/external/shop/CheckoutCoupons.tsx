"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import type { ShopCheckout } from "@/modules/external/shop/useShopCheckout";

/**
 * "Your coupons" on the website checkout and the customer app: every coupon this
 * customer can use online, one tap to apply. The server says why one does not fit
 * this cart. The code box stays for a private code, which is never listed.
 */
export default function CheckoutCoupons({ c }: { c: ShopCheckout }) {
    const [typing, setTyping] = useState(false);
    const p = c.tierPreview;
    const offers = p?.offers ?? [];
    const applied = new Set([p?.coupon, p?.freeGrant, p?.moneyGrant, p?.onTop].flatMap((x) => (x ? [x.code] : [])));
    const typedIsListed = offers.some((o) => o.code === c.couponCode);
    const boxOpen = typing || offers.length === 0 || (!!c.couponCode && !typedIsListed);

    const apply = (code: string) => {
        c.setCouponCode(code);
        c.setCouponDraft("");
    };
    const remove = () => apply("");

    return (
        <div className="space-y-2 text-sm">
            {offers.length > 0 && (
                <>
                    <h3 className="font-semibold">Your coupons</h3>
                    <ul className="divide-y rounded-lg border">
                        {offers.map((o) => {
                            const typed = !!o.code && o.code === c.couponCode;
                            const on = applied.has(o.code ?? o.title);
                            const why = on ? null : ((typed ? p?.couponError : null) ?? o.problem);
                            return (
                                <li key={o.id} className="flex items-center justify-between gap-3 px-3 py-2">
                                    <div className="min-w-0">
                                        <p className="font-medium">{o.benefit}</p>
                                        <p className="text-xs">{o.items}</p>
                                        <p className="text-xs text-muted-foreground">
                                            {[o.code, o.mine ? "Just for you" : null].filter(Boolean).join(" · ")}
                                        </p>
                                        {why && <p className="text-xs text-amber-700 dark:text-amber-400">{why}</p>}
                                    </div>
                                    {typed ? (
                                        <button type="button" onClick={remove} className="h-10 shrink-0 px-2 font-medium text-destructive">Remove</button>
                                    ) : on ? (
                                        <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400"><Check className="size-4" /> Applied</span>
                                    ) : o.code ? (
                                        <button
                                            type="button"
                                            disabled={!!o.problem}
                                            onClick={() => { apply(o.code!); setTyping(false); }}
                                            className="h-10 shrink-0 px-2 font-semibold text-primary disabled:text-muted-foreground disabled:opacity-60"
                                        >
                                            Apply
                                        </button>
                                    ) : null}
                                </li>
                            );
                        })}
                    </ul>
                </>
            )}
            {!boxOpen ? (
                <button type="button" onClick={() => setTyping(true)} className="text-xs font-medium text-primary underline-offset-2 hover:underline">
                    Have another code? Enter it
                </button>
            ) : (
                <div className="flex gap-2">
                    <input
                        value={c.couponCode && !typedIsListed ? c.couponCode : c.couponDraft}
                        readOnly={!!c.couponCode && !typedIsListed}
                        onChange={(e) => c.setCouponDraft(e.target.value.toUpperCase())}
                        placeholder="Coupon code"
                        aria-label="Coupon code"
                        className="h-10 min-w-0 flex-1 rounded-lg border bg-background px-3 uppercase outline-none focus:border-primary"
                    />
                    {c.couponCode && !typedIsListed ? (
                        <button type="button" onClick={remove} className="h-10 px-2 font-medium text-destructive">Remove</button>
                    ) : (
                        <button type="button" disabled={!c.couponDraft.trim()} onClick={() => apply(c.couponDraft.trim())} className="h-10 px-2 font-semibold text-primary disabled:opacity-50">Apply</button>
                    )}
                </div>
            )}
            {c.couponCode && !typedIsListed && p?.couponError && <p className="text-xs text-destructive">{p.couponError}</p>}
            {c.couponDiscount > 0 && p?.coupon?.droppedTier && (
                <p className="text-xs text-muted-foreground">This coupon doesn&apos;t combine with the level discount — the better deal applies.</p>
            )}
        </div>
    );
}
