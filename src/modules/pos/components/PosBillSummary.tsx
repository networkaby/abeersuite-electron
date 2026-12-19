"use client";

// Shared POS bill-summary footer — the Subtotal → discounts → coupon / gift-card
// → Adjustments form → Total → Checkout block. It was a ~320-line byte-identical
// copy in PosScreen (Sale) and PosQuoteScreen (Order / Estimate); the only real
// difference between the two was the Checkout button (its label + onClick vary by
// mode), so that is injected by each screen via `checkoutSlot`.
//
// Every value the markup uses is passed in as an explicitly-named prop and the
// JSX below is the original verbatim — so behaviour and wiring are unchanged.

import { useState, type Dispatch, type SetStateAction } from "react";
import {
    Award, Plus, Tag, X, Sparkles, CreditCard, Gift,
} from "lucide-react";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatInr, parseDecimalInput, parseDigitsInput } from "@/shared/lib/format";
import { type Snapshot, type CartLine, type CouponHit, type OnTopHit } from "@/modules/pos/lib/posDraftTypes";
import { type TierResult } from "@/shared/lib/pricing";
import type { EditBill } from "@/modules/pos/hooks/usePosBilling";
import { toast } from "sonner";
import { POS_MAX_ROUND_OFF } from "@/shared/lib/constants/inventory";

type GiftCardState = { id: number; code: string; balance: number };

// Local text-input sanitiser — identical to the one in the screens (small, pure).
function numSignedStr(s: string): string {
    const sign = s.trimStart().startsWith("-") ? "-" : "";
    return sign + parseDecimalInput(s);
}

type BillDiscountBox = {
    /** ₹ really taken off now — less than typed once the bill's Gap is smaller. */
    applied: number;
    /** The most the bill can take; null = no item has a lowest price. */
    max: number | null;
    str: string;
    setStr: (v: SetStateAction<string>) => void;
};

/** One tax-inclusive ₹ off the whole bill, shared into the product prices
 *  (usePosBilling). Shows what was typed while typing, else what is applied. */
function BillDiscountInput({ applied, max, str, setStr }: BillDiscountBox) {
    const [focused, setFocused] = useState(false);
    return (
        <div className="flex items-center gap-1">
            <Label htmlFor="pos-bill-discount" className="text-muted-foreground">Discount</Label>
            <Input
                id="pos-bill-discount"
                type="text"
                inputMode="decimal"
                value={focused ? str : str && applied > 0 ? applied.toFixed(2) : ""}
                disabled={max == null}
                onFocus={() => setFocused(true)}
                onChange={(e) => setStr(parseDecimalInput(e.target.value))}
                onBlur={() => {
                    setFocused(false);
                    const typed = Number(str) || 0;
                    if (max == null || typed <= max + 0.001) return;
                    setStr(max > 0 ? max.toFixed(2) : "");
                    toast.info(max > 0
                        ? `Discount is limited to ${formatInr(max)} on this bill`
                        : "No discount left on this bill — items are at their lowest price");
                }}
                placeholder="0.00"
                className="h-7 w-18 text-right text-xs"
                title={max == null
                    ? "No item on this bill has a lowest price, so a bill discount can't be given"
                    : `₹ off the whole bill (incl. GST), up to ${formatInr(max)}`}
            />
        </div>
    );
}

export type PosBillSummaryProps = {
    // Totals
    subtotal: number;
    tax: number;
    total: number;
    totalDiscount: number;
    /** Real hand-discount headroom left on the bill (incl ₹), null = no floored lines. */
    totalGapRupees?: number | null;
    discountPct: number;
    /** Synthetic tier % — the discount as a share of the tag (incl. GST) the customer
     *  sees. Shown in place of the configured "% of cost". */
    synthDiscountPct: number;
    discountAmount: number;
    /** Spend tiers resolved against the live cart (usePosBilling), not the snapshot. */
    tier?: TierResult;

    // Snapshot + loyalty redemption
    snapshot: Snapshot | null;
    rates: Snapshot["loyaltyRates"];
    canRedeem: boolean;
    loyaltyBalance: number;
    redeemBlocked: boolean;
    maxRedeemablePts: number;
    redeemOn: boolean;
    setRedeemOn: Dispatch<SetStateAction<boolean>>;
    redeemPointsStr: string;
    setRedeemPointsStr: Dispatch<SetStateAction<string>>;
    effRedemptionRupees: number;

    // Coupon
    appliedCoupon: CouponHit | null;
    setAppliedCoupon: Dispatch<SetStateAction<CouponHit | null>>;
    autoCoupon: CouponHit | null;
    /** ✕ on the auto coupon: this bill goes without it. */
    autoCouponSkipped: boolean;
    setAutoCouponSkipped: (skipped: boolean) => void;
    couponRupees: number;
    couponDroppedTier: boolean;
    /** Item-only coupon: only its own items lose the tier discount and points. */
    couponItemsOnly: boolean;
    couponBlockedLoyalty: boolean;
    couponCodeStr: string;
    setCouponCodeStr: Dispatch<SetStateAction<string>>;
    applyCoupon: () => void | Promise<void>;
    couponBusy: boolean;
    // Independent free-grant coupon (FREE_ITEM / BOGO) — applies ON TOP of the
    // money coupon and grants free items at zero price (FREE badge on the bill).
    appliedFree: OnTopHit | null;
    // Best AUTO on-top hit (grant or partial) — the partial's "− ₹X on top"
    // row when no manual on-top is applied.
    autoFree: OnTopHit | null;
    clearFreeCoupon: () => void;
    applyFreeCoupon: (code?: string) => void | Promise<void>;
    freeBusy: boolean;

    // Gift card
    giftCard: GiftCardState | null;
    setGiftCard: Dispatch<SetStateAction<GiftCardState | null>>;
    giftCardCodeStr: string;
    setGiftCardCodeStr: Dispatch<SetStateAction<string>>;
    applyGiftCard: () => void | Promise<void>;
    gcBusy: boolean;
    giftCardApplied: number;
    payableTotal: number;
    /** A posted sale being re-saved: its own coupon and gift card show as they
     *  are, with no boxes to add new ones (see usePosBilling `editBill`). */
    editBill?: Pick<EditBill, "coupon" | "gift"> | null;

    // Adjustments (shipping / round-off) — always visible, no toggle. Charges
    // moved out to the cart area (PosScreenShell).
    // The typed amount is tax-INCLUSIVE, same as a product price — the GST it
    // carries (rate inherited from the bill's goods — see resolveShippingGstRate)
    // is staff's non-concern; it's folded in for print/customer display only
    // (usePosBilling → posExtraCharges → priceLadder), never shown on this form.
    shippingAmtStr: string;
    setShippingAmtStr: (v: SetStateAction<string>) => void;
    /** The Discount ₹ box; null = not offered (a saved bill being edited). */
    billDiscount: BillDiscountBox | null;
    roundOff: number;
    autoRoundOff: number;
    roundOffStr: string;
    setRoundOffStr: (v: SetStateAction<string>) => void;
    roundOffManuallyEdited: boolean;
    setRoundOffManuallyEdited: (v: SetStateAction<boolean>) => void;

    // Cart + the mode-specific checkout button
    cart: CartLine[];
    /** What the whole bill comes to by each way of paying (payment-method MDR) —
     *  the figures the cashier reads out. Empty = no method costs anything. */
    methodTotals?: { label: string; amount: number; note?: string }[];
    checkoutSlot: React.ReactNode;
};

export function PosBillSummary({
    subtotal, tax, totalDiscount, totalGapRupees, discountPct, synthDiscountPct, discountAmount, tier,
    snapshot, rates, canRedeem, loyaltyBalance, redeemBlocked, maxRedeemablePts,
    redeemOn, setRedeemOn, redeemPointsStr, setRedeemPointsStr, effRedemptionRupees,
    appliedCoupon, setAppliedCoupon, autoCoupon, autoCouponSkipped, setAutoCouponSkipped, couponRupees, couponDroppedTier, couponItemsOnly,
    couponBlockedLoyalty, couponCodeStr, setCouponCodeStr, applyCoupon, couponBusy,
    appliedFree, autoFree, clearFreeCoupon,
    giftCard, setGiftCard, giftCardCodeStr, setGiftCardCodeStr, applyGiftCard, gcBusy,
    giftCardApplied, payableTotal, editBill,
    shippingAmtStr, setShippingAmtStr, billDiscount,
    autoRoundOff, roundOffStr, setRoundOffStr, roundOffManuallyEdited,
    setRoundOffManuallyEdited,
    methodTotals,
    checkoutSlot,
}: PosBillSummaryProps) {
    return (
        <div className="shrink-0 space-y-1.5 border-t border-emerald-300/30 bg-linear-to-t from-emerald-50/60 to-transparent px-3 py-1 dark:border-emerald-500/20 dark:from-emerald-950/15">
            {/* Subtotal is the tax-INCLUSIVE cart value (price-tag-style).
                When the operator hasn't added shipping / round-off / charges,
                Subtotal equals Total. The CGST/SGST split underneath is
                informational — cashiers and printed receipts show the breakdown
                but the math has already happened in the per-line inclusive price. */}
            {/* Subtotal — the tax (incl.) SGST/CGST breakdown rides in the
                middle of this bar so it no longer needs its own row. */}
            <div className="flex items-center gap-2 text-xs">
                <span>Subtotal</span>
                <div className="ml-auto flex items-center gap-2">
                    {tax > 0.005 && (
                        <span className="text-[10px] font-normal tabular-nums text-muted-foreground">
                            incl. GST · SGST {formatInr(tax / 2)} + CGST {formatInr(tax / 2)} = {formatInr(tax)}
                        </span>
                    )}
                    <span className="font-medium text-emerald-800 dark:text-emerald-300">{formatInr(subtotal + tax)}</span>
                </div>
            </div>
            {/* Discounts — each kind is its own chip, joined by a "+" since
                they add up. One flex-wrap row; extra discount types wrap to
                the next line instead of each eating a full row. */}
            {(() => {
                const chips: React.ReactNode[] = [];
                // Every title feeds the discount (periods apply independently), so the
                // chip explains the whole stack, not one winner. These come from the live
                // resolution in usePosBilling — snapshot.tierTitles is history-only and
                // would miss a CURRENT_SALE title earned by the bill on screen.
                const titles = tier?.titles ?? [];
                // Tier discount — automatic, display-only
                if (discountPct > 0) {
                    chips.push(
                        <span key="tier" className={`inline-flex items-center gap-1.5 ${couponDroppedTier ? "text-muted-foreground line-through opacity-60" : "text-emerald-600 dark:text-emerald-400"}`}>
                            <span
                                className="cursor-help underline decoration-dotted underline-offset-2"
                                title={couponDroppedTier
                                    ? "Tier discount is replaced by the applied non-stackable coupon."
                                    : `Automatic spend-tier discount, computed as a % of item cost (incl. tax) and applied before GST — so margin% and tier% at the same rate break even. The % shown is the synthetic share of the tag; the configured cost-% (${discountPct}%) stays in Customer Tiers. Periods apply independently, so they add up${titles.length > 0 ? `: ${titles.map((t) => `${t.levelName} of "${t.periodName}" ${t.discountPct}%`).join(" + ")}` : ""}.`}
                            >
                                Level Discount ({tier?.badgeLevelName ? `${tier.badgeLevelName} · ` : ""}{synthDiscountPct}%)
                            </span>
                            <span className="font-medium tabular-nums">− {formatInr(discountAmount)}</span>
                        </span>,
                    );
                }
                // Loyalty redemption — interactive (tick + points input). The
                // resulting − ₹ rides inside this same chip, so it no longer
                // needs a separate "Points redeemed" row.
                if (canRedeem && loyaltyBalance > 0) {
                    chips.push(
                        <span key="redeem" className="inline-flex items-center gap-1.5 text-muted-foreground">
                            <Label htmlFor="pos-redeem-tick" className="inline-flex items-center h-5 gap-1.5">
                                <Checkbox
                                    id="pos-redeem-tick"
                                    checked={redeemOn && !couponBlockedLoyalty}
                                    disabled={redeemBlocked || couponBlockedLoyalty}
                                    onCheckedChange={(v) => {
                                        const on = v === true;
                                        setRedeemOn(on);
                                        // Tick → apply the most the customer can actually redeem:
                                        // the smaller of their balance and the cart's cap (editable).
                                        setRedeemPointsStr(on ? String(Math.min(maxRedeemablePts, loyaltyBalance)) : "");
                                    }}
                                />
                                <Award size={12} /> Redeem points
                            </Label>
                            {redeemOn && !redeemBlocked && !couponBlockedLoyalty && (
                                <Input
                                    id="pos-redeem"
                                    type="text"
                                    inputMode="numeric"
                                    value={redeemPointsStr}
                                    onChange={(e) => setRedeemPointsStr(parseDigitsInput(e.target.value))}
                                    placeholder="0"
                                    className="h-5 w-20 text-right text-xs"
                                />
                            )}
                            <span className="text-[10px] opacity-70">
                                {couponBlockedLoyalty
                                    ? "(blocked by coupon)"
                                    : redeemBlocked
                                        ? `(redeem from ${formatInr(rates?.minRedeemInvoiceValue ?? 0)})`
                                        : `(${loyaltyBalance} avail · ${formatInr(rates?.redeemValue ?? 0)}/pt)`}
                            </span>
                            {effRedemptionRupees > 0.005 && (
                                <span className="font-medium tabular-nums text-emerald-600 dark:text-emerald-400">− {formatInr(effRedemptionRupees)}</span>
                            )}
                        </span>,
                    );
                }
                const showGap = totalGapRupees != null;
                if (chips.length === 0 && !showGap) return null;
                return (
                    <div className="flex items-start justify-between gap-2 text-[11px]">
                        {/* breakdown chips on the left, "+" between chips only */}
                        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
                            {chips.flatMap((chip, i) =>
                                i === 0
                                    ? [chip]
                                    : [<Plus key={`sep-${i}`} size={10} className="shrink-0 text-muted-foreground/65" />, chip],
                            )}
                        </div>
                        {/* combined total on the right of the SAME line */}
                        <span className="flex shrink-0 items-center gap-3 whitespace-nowrap font-medium tabular-nums">
                            {/* What staff may still cut by hand across the bill, after every discount above. */}
                            {totalGapRupees != null && (
                                <span className={totalGapRupees < 0.005 ? "text-red-600 dark:text-red-400" : "text-amber-700 dark:text-amber-300"}>
                                    Gap {formatInr(Math.max(0, totalGapRupees))}
                                </span>
                            )}
                            {totalDiscount > 0.005 && (
                                <span className="text-emerald-600 dark:text-emerald-400">
                                    Total discount − {formatInr(totalDiscount)}
                                </span>
                            )}
                        </span>
                    </div>
                );
            })()}

            {/* Coupon · Gift card · Shipping · Round-off — one row, split into two
                groups by a vertical divider (offers | adjustments). */}
            {/* <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs"> */}
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-condensed">
                {/* ── Coupon ────────────────────────────────────────
                Code entry; the server validates + owns the ₹ value.
                A non-stackable coupon replaces the tier discount and
                blocks loyalty (shown struck-through above). */}
                {snapshot && editBill && (editBill.coupon || editBill.gift) && (
                    <div className="flex flex-wrap items-center gap-2 text-xs" title="Kept from the sale — an edit adds no new coupon or gift card">
                        {editBill.coupon && (
                            <span className="inline-flex items-center gap-1.5">
                                <Tag size={12} className="shrink-0 text-muted-foreground" />
                                <span className="rounded bg-rose-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">{editBill.coupon.code}</span>
                                <span className="font-medium tabular-nums text-emerald-600 dark:text-emerald-400">− {formatInr(couponRupees)}</span>
                            </span>
                        )}
                        {editBill.gift && (
                            <span className="inline-flex items-center gap-1.5">
                                <CreditCard size={12} className="shrink-0 text-muted-foreground" />
                                <span className="rounded bg-teal-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-teal-700 dark:bg-teal-500/15 dark:text-teal-300">{editBill.gift.code ?? "Gift card"}</span>
                                <span className="font-medium tabular-nums text-emerald-600 dark:text-emerald-400">− {formatInr(giftCardApplied)}</span>
                            </span>
                        )}
                    </div>
                )}
                {snapshot && !editBill && (
                    <div className="flex items-center gap-2 text-xs">
                        <Tag size={12} className="shrink-0 text-muted-foreground" />
                        {appliedCoupon ? (
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="rounded bg-rose-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
                                    {appliedCoupon.code ?? "AUTO"}
                                </span>
                                {appliedCoupon.freeLines?.length ? (
                                    // Rule 3 — a fully-free coupon won the money
                                    // slot: show its FREE lines instead of −₹0.
                                    <span className="font-medium tabular-nums text-emerald-600 dark:text-emerald-400">
                                        {appliedCoupon.freeLines.map((f) => `${f.freeQty}× ${f.productName}`).join(" + ")} FREE
                                    </span>
                                ) : (
                                    <span className="font-medium tabular-nums text-emerald-600 dark:text-emerald-400">− {formatInr(couponRupees)}</span>
                                )}
                                {(couponDroppedTier || couponItemsOnly) && <span className="text-[10px] text-amber-600 dark:text-amber-400">{couponItemsOnly ? "no tier / points on its items" : "replaces tier"}</span>}
                                {couponBlockedLoyalty && <span className="text-[10px] text-amber-600 dark:text-amber-400">blocks loyalty</span>}
                                <Button size="icon" variant="ghost" className="h-5 w-5" onClick={() => { setAppliedCoupon(null); setCouponCodeStr(""); }}>
                                    <X size={12} />
                                </Button>
                            </div>
                        ) : (
                            <div className="flex flex-wrap items-center gap-2">
                                {autoCoupon && (
                                    <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-1.5 py-0.5 text-[11px] text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                                        <Sparkles size={11} /> {autoCoupon.code ? ` ${autoCoupon.code}` : ""} · − {formatInr(autoCoupon.rupees)}
                                        <Button size="icon" variant="ghost" className="h-4 w-4" title="Skip the auto coupon on this bill" aria-label="Skip the auto coupon on this bill" onClick={() => setAutoCouponSkipped(true)}>
                                            <X size={11} />
                                        </Button>
                                    </span>
                                )}
                                {autoCouponSkipped && (
                                    <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                                        Auto coupon off
                                        <Button size="sm" variant="link" className="h-5 px-1 text-[11px]" onClick={() => setAutoCouponSkipped(false)}>Undo</Button>
                                    </span>
                                )}
                                <Input
                                    value={couponCodeStr}
                                    onChange={(e) => setCouponCodeStr(e.target.value.toUpperCase())}
                                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void applyCoupon(); } }}
                                    placeholder="Coupon code"
                                    className="h-7 w-36 font-mono text-xs"
                                />
                                <Button size="sm" variant="outline" className="h-7" disabled={couponBusy || !couponCodeStr.trim()} onClick={() => void applyCoupon()}>
                                    Apply
                                </Button>
                            </div>
                        )}
                        {/* Independent FREE_ITEM / BOGO coupon — rides ON TOP of the
                        money coupon. Fully free → grants free items (zero price +
                        FREE badge on the bill); partial (<100%) → a ₹ discount
                        shown as "− ₹X on top" (rule 2). */}
                        {appliedFree && appliedFree.freeLines.length > 0 && (
                            <div className="flex items-center gap-2">
                                <Gift size={12} className="shrink-0 text-emerald-600 dark:text-emerald-400" />
                                <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                                    {appliedFree.code ?? "FREE"}
                                </span>
                                <span className="font-medium tabular-nums text-emerald-600 dark:text-emerald-400">
                                    {appliedFree.freeLines.map((f) => `${f.freeQty}× ${f.productName}`).join(" + ")} FREE
                                </span>
                                <Button size="icon" variant="ghost" className="h-5 w-5" title="Remove free items" onClick={clearFreeCoupon}>
                                    <X size={12} />
                                </Button>
                            </div>
                        )}
                        {appliedFree?.onTop && (
                            <div className="flex items-center gap-2">
                                <Sparkles size={12} className="shrink-0 text-emerald-600 dark:text-emerald-400" />
                                <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                                    {appliedFree.code ?? "ON TOP"}
                                </span>
                                <span className="font-medium tabular-nums text-emerald-600 dark:text-emerald-400">− {formatInr(appliedFree.rupees ?? 0)} on top</span>
                                <Button size="icon" variant="ghost" className="h-5 w-5" title="Remove on-top discount" onClick={clearFreeCoupon}>
                                    <X size={12} />
                                </Button>
                            </div>
                        )}
                        {autoFree?.onTop && !appliedFree && (
                            <div className="flex items-center gap-2">
                                <Sparkles size={12} className="shrink-0 text-emerald-600 dark:text-emerald-400" />
                                <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                                    {autoFree.code ?? "AUTO"} · − {formatInr(autoFree.rupees ?? 0)} on top
                                </span>
                            </div>
                        )}
                    </div>
                )}

                {/* ── Gift card (payment tender) ─────────────────────
                Draws min(balance, bill) toward the total; the cashier
                collects the remaining "Pay" amount in cash/UPI. */}
                {snapshot && !editBill && (
                    <div className="flex items-center gap-2 text-xs">
                        <CreditCard size={12} className="shrink-0 text-muted-foreground" />
                        {giftCard ? (
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="rounded bg-teal-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-teal-700 dark:bg-teal-500/15 dark:text-teal-300">
                                    {giftCard.code}
                                </span>
                                <span className="font-medium tabular-nums text-emerald-600 dark:text-emerald-400">− {formatInr(giftCardApplied)}</span>
                                <span className="text-[10px] text-muted-foreground">bal {formatInr(Math.max(0, giftCard.balance - giftCardApplied))} after</span>
                                <Button size="icon" variant="ghost" className="h-5 w-5" onClick={() => { setGiftCard(null); setGiftCardCodeStr(""); }}>
                                    <X size={12} />
                                </Button>
                            </div>
                        ) : (
                            <div className="flex items-center gap-1.5">
                                <Input
                                    value={giftCardCodeStr}
                                    onChange={(e) => setGiftCardCodeStr(e.target.value.toUpperCase())}
                                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void applyGiftCard(); } }}
                                    placeholder="Gift card code"
                                    className="h-7 w-36 font-mono text-xs"
                                />
                                <Button size="sm" variant="outline" className="h-7" disabled={gcBusy || !giftCardCodeStr.trim()} onClick={() => void applyGiftCard()}>
                                    Redeem
                                </Button>
                            </div>
                        )}
                    </div>
                )}

                {/* Divider between the offers group (coupon / gift card) and the
                    adjustments group (shipping / round-off). Hidden on a narrow
                    wrap so it never dangles at the start of a wrapped line. */}
                {snapshot && <div className="hidden h-4 w-px shrink-0 self-center bg-border sm:block" />}

                {/* Shipping — typed amount is tax-INCLUSIVE, same as a product
                    price. No GST hint here: that breakdown is for print /
                    customer display only (priceLadder), not staff entry. */}
                <div className="flex items-center gap-2">
                    <Label htmlFor="pos-shipping" className="text-muted-foreground">Shipping</Label>
                    <Input
                        id="pos-shipping"
                        type="text"
                        inputMode="decimal"
                        value={shippingAmtStr}
                        onChange={(e) => setShippingAmtStr(parseDecimalInput(e.target.value))}
                        placeholder="0.00"
                        className="h-7 w-18 text-right text-xs"
                    />
                </div>
                {/* Round-off */}
                <div className="flex items-center gap-1">
                    <Label htmlFor="pos-roundoff" className="text-muted-foreground">
                        R-off
                        {/* {!roundOffManuallyEdited && Math.abs(autoRoundOff) >= 0.005 && (
                            <span className="ml-1 text-[10px] text-emerald-600">auto</span>
                        )} */}
                    </Label>
                    <Input
                        id="pos-roundoff"
                        type="text"
                        inputMode="decimal"
                        value={
                            roundOffManuallyEdited
                                ? roundOffStr
                                : (Math.abs(autoRoundOff) >= 0.005 ? autoRoundOff.toFixed(2) : "")
                        }
                        onChange={(e) => {
                            setRoundOffManuallyEdited(true);
                            setRoundOffStr(numSignedStr(e.target.value));
                        }}
                        placeholder="auto"
                        className="h-7 w-16 text-right text-xs"
                        title="Auto-rounded to whole rupee. Type a value (up to ±₹1) to override; clear to restore auto."
                        onBlur={(e) => {
                            // Empty field → back to auto mode.
                            if (e.target.value.trim() === "") {
                                setRoundOffManuallyEdited(false);
                                setRoundOffStr("");
                                return;
                            }
                            // Held to ±₹1 — bigger cuts go through a discount (lowest-price wall).
                            const v = Number(e.target.value);
                            if (Number.isFinite(v) && Math.abs(v) > POS_MAX_ROUND_OFF) {
                                setRoundOffStr((v < 0 ? -POS_MAX_ROUND_OFF : POS_MAX_ROUND_OFF).toFixed(2));
                                toast.info(`R-off is limited to ±₹${POS_MAX_ROUND_OFF}`);
                            }
                        }}
                    />
                </div>
                {billDiscount && <BillDiscountInput {...billDiscount} />}
            </div>
            {giftCardApplied > 0.005 && (
                <div className="flex items-center justify-between text-xs font-medium">
                    <span className="text-muted-foreground">Pay (after gift card)</span>
                    <span className="tabular-nums">{formatInr(payableTotal)}</span>
                </div>
            )}

            {/* By way of paying — the totals the cashier reads out. */}
            {methodTotals && methodTotals.length > 1 && (
                <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px]">
                    {methodTotals.map((m) => (
                        <span key={`${m.label}·${m.note ?? ""}`} className="whitespace-nowrap">
                            <span className="text-muted-foreground">{m.label}</span>{" "}
                            <span className="font-medium tabular-nums">{formatInr(m.amount)}</span>
                            {m.note && <span className="text-muted-foreground"> ({m.note})</span>}
                        </span>
                    ))}
                </div>
            )}

            {/* Total rides inside the checkout button label (each screen stamps
                its own: "Checkout · ₹1,234") — no standalone Total row, so the
                footer is one line shorter. */}
            <div className="border-t border-border pt-2">{checkoutSlot}</div>
        </div>
    );
}
