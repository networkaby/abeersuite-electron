// Coupon wording, shared by every screen and message, plus the email share link.
// No DB, no React (client-safe). WhatsApp goes through the API (sendCoupon.ts).

import { formatInrLoose } from "@/shared/lib/format/moneyInr";
import { BUSINESS_TIME_ZONE } from "@/shared/lib/constants/business";

export interface CouponShareInfo {
    brandName: string;
    code: string;
    name: string;
    /// Human value, e.g. "20% off (max ₹500)" or "₹500 off".
    value: string;
    minBill?: number | null;
    validUntil?: string | null;
}

const fmtINR = formatInrLoose;

// Numeric mechanic fields shared by the message, the image, and the print card.
// Values are `unknown` so this stays Prisma-free yet accepts a Prisma Decimal
// (from server routes), a plain number/string (from the client), or null —
// Number() coerces all three at runtime.
export interface CouponValueFields {
    type: "PERCENT" | "FLAT" | "FREE_ITEM" | "BOGO" | "SET_PRICE";
    percentOff?: unknown;
    maxDiscountAmt?: unknown;
    flatAmt?: unknown;
    buyQty?: unknown;
    getQty?: unknown;
    setPriceAmt?: unknown;
    freeQty?: unknown;
    freeDiscountPct?: unknown;
    freeProduct?: { name: string } | null;
    buyProduct?: { name: string } | null;
}
const num = (v: unknown) => Number(v ?? 0);

/// Big, punchy headline for the visual card/image, e.g. "20% OFF", "₹500 OFF".
export function couponHeadline(c: CouponValueFields): string {
    switch (c.type) {
        case "PERCENT": return `${num(c.percentOff)}% OFF`;
        case "FLAT":    return `${fmtINR(num(c.flatAmt))} OFF`;
        case "FREE_ITEM": return "FREE ITEM";
        case "BOGO":    return `BUY ${num(c.buyQty)} GET ${num(c.getQty)}`;
        case "SET_PRICE": return `${fmtINR(num(c.setPriceAmt))} EACH`;
    }
}

/// What the coupon gives, in words, e.g. "20% off up to ₹500". The ONE wording
/// for customers: office share, print card, portal, app and WhatsApp.
export function couponValueText(c: CouponValueFields): string {
    switch (c.type) {
        case "PERCENT": return `${num(c.percentOff)}% off${num(c.maxDiscountAmt) > 0 ? ` up to ${fmtINR(num(c.maxDiscountAmt))}` : ""}`;
        case "FLAT":    return `${fmtINR(num(c.flatAmt))} off`;
        case "SET_PRICE": return `Special price ${fmtINR(num(c.setPriceAmt))} each`;
        case "FREE_ITEM": {
            const qty = num(c.freeQty ?? 1);
            const item = `${qty > 1 ? `${qty} × ` : ""}${c.freeProduct?.name ?? "item"}`;
            return isFree(c) ? `Free ${item}` : `${num(c.freeDiscountPct)}% off ${item}`;
        }
        case "BOGO": {
            const get = c.freeProduct?.name ?? c.buyProduct?.name;
            return `Buy ${num(c.buyQty ?? 1)}${c.buyProduct ? ` ${c.buyProduct.name}` : ""} get ${num(c.getQty ?? 1)}${get ? ` ${get}` : ""} ${isFree(c) ? "free" : `at ${num(c.freeDiscountPct)}% off`}`;
        }
    }
}

/// The two lines of the coupon card: the offer big, the rest of it under.
export function couponCardTitle(c: CouponValueFields): { big: string; small: string } {
    switch (c.type) {
        case "PERCENT": return { big: `${num(c.percentOff)}% off`, small: num(c.maxDiscountAmt) > 0 ? `up to ${fmtINR(num(c.maxDiscountAmt))}` : "" };
        case "FLAT":    return { big: `${fmtINR(num(c.flatAmt))} off`, small: "" };
        case "SET_PRICE": return { big: `${fmtINR(num(c.setPriceAmt))} each`, small: "Special price" };
        case "FREE_ITEM": {
            const qty = num(c.freeQty ?? 1);
            return { big: isFree(c) ? "Free gift" : `${num(c.freeDiscountPct)}% off`, small: `${qty > 1 ? `${qty} × ` : ""}${c.freeProduct?.name ?? "item"}` };
        }
        case "BOGO": return {
            big: `Buy ${num(c.buyQty ?? 1)} get ${num(c.getQty ?? 1)}`,
            small: `${c.freeProduct?.name ?? c.buyProduct?.name ?? ""} ${isFree(c) ? "free" : `at ${num(c.freeDiscountPct)}% off`}`.trim(),
        };
    }
}

export interface CouponTermFields {
    type: CouponValueFields["type"];
    applyMode: "CODE" | "AUTO";
    code: string | null;
    eligibility: "ANY" | "NEW" | "RETURNING";
    ownerAccountId: number | null;
    perCustomerLimit: number | null;
    totalUsageLimit: number | null;
    stackable: boolean;
    stackScope: "BILL" | "LINE";
    independent: boolean;
}

export interface CouponItemFields extends CouponValueFields {
    rules: { kind: string; product?: { name: string } | null; brand?: { name: string } | null; group?: { name: string } | null; category?: { name: string } | null }[];
}

/// What the coupon works on, from its own item rules: "Only on Printers, CCTV
/// Cameras", "All items except Laptops". A gift follows the bill, not the rules.
export function couponItemsText(c: CouponItemFields): string {
    if (c.type === "FREE_ITEM" && isFree(c)) return "On any purchase";
    if (c.type === "BOGO" && isFree(c)) return c.buyProduct ? `When you buy ${c.buyProduct.name}` : "When you buy any item";
    const names = (kind: string) => {
        const all = [...new Set(c.rules.filter((r) => r.kind === kind)
            .map((r) => r.product?.name ?? [r.brand?.name, r.group?.name, r.category?.name].filter(Boolean).join(" ")).filter(Boolean))];
        return all.length > 3 ? `${all.slice(0, 3).join(", ")} and more` : all.join(", ");
    };
    const only = names("INCLUDE"), not = names("EXCLUDE");
    if (only) return `Only on ${only}${not ? `, except ${not}` : ""}`;
    if (c.type === "FREE_ITEM" && c.freeProduct) return `Only on ${c.freeProduct.name}`;
    return not ? `All items except ${not}` : "On all items";
}

/// How to use one coupon, as one line. A private code is not in the checkout list.
export function couponHowTo(c: { channels: "POS" | "SHOP" | "BOTH"; applyMode: "CODE" | "AUTO"; isPrivate: boolean; ownerAccountId: number | null }): string {
    const online = c.applyMode === "AUTO" ? "it applies by itself at checkout"
        : c.isPrivate && c.ownerAccountId == null ? "enter the code at checkout" : "tap Apply at checkout";
    return [
        c.channels !== "SHOP" && "At our counter, show this message before billing",
        c.channels !== "POS" && `On our website or app, ${online}`,
    ].filter(Boolean).join(". ");
}

/// The conditions the card does not show, on one line (WhatsApp refuses a line
/// break inside a template field). `capPct` = the shop's limit on a bill's discount.
export function couponTerms(c: CouponTermFields, capPct: number | null): string {
    // A free gift on top of the bill leaves the other discounts alone.
    const onTop = c.independent && (c.type === "FREE_ITEM" || c.type === "BOGO");
    return [
        c.ownerAccountId != null && "Only for you",
        c.eligibility === "NEW" && "For new customers only",
        c.eligibility === "RETURNING" && "For returning customers only",
        c.perCustomerLimit != null && (c.perCustomerLimit === 1 ? "One use per customer" : `${c.perCustomerLimit} uses per customer`),
        c.totalUsageLimit != null && "Limited offer, first come first served",
        !onTop && !c.stackable && (c.stackScope === "BILL" ? "Not with level discount or points" : "No level discount or points on the items it covers"),
        !onTop && capPct != null && `Total discount on a bill is up to ${capPct}%`,
        c.applyMode === "AUTO" && c.code && "Also applies by itself",
    ].filter(Boolean).join(" · ") || "No other condition";
}

const isFree = (c: CouponValueFields) => c.freeDiscountPct == null || num(c.freeDiscountPct) >= 99.5;

/// The last day a coupon works, shop time: "31 Dec 2026". An end saved as
/// midnight stops before that day begins, so its last usable day is the one before.
export function couponLastDay(endsAt: Date | string): string {
    return new Date(new Date(endsAt).getTime() - 1).toLocaleDateString("en-GB", {
        timeZone: BUSINESS_TIME_ZONE, day: "numeric", month: "short", year: "numeric",
    });
}

/// Why a coupon cannot be given out right now; null = fine.
export function couponShareBlock(
    c: { isActive: boolean; startsAt?: Date | string | null; endsAt?: Date | string | null; totalUsageLimit?: number | null },
    used: number,
    now: Date = new Date(),
): string | null {
    if (!c.isActive) return "Coupon is switched off";
    if (c.startsAt && new Date(c.startsAt) > now) return "Coupon has not started yet";
    if (c.endsAt && new Date(c.endsAt) < now) return "Coupon has expired";
    if (c.totalUsageLimit != null && used >= c.totalUsageLimit) return "Coupon is fully used";
    return null;
}

/// Where a coupon works, for "Use at: …".
export function couponUseAt(channels: "POS" | "SHOP" | "BOTH"): string {
    if (channels === "POS") return "our shop counter";
    return channels === "SHOP" ? "our website or app" : "our shop counter, website or app";
}

/// The email body.
export function couponMessage(info: CouponShareInfo): string {
    const lines = [
        `🎟️ ${info.brandName} coupon — ${info.name}`,
        ``,
        info.value,
        `🎟️ CODE: ${info.code}`,
    ];
    if (info.minBill && info.minBill > 0) lines.push(`Min bill: ${fmtINR(info.minBill)}`);
    if (info.validUntil) lines.push(`Valid till: ${couponLastDay(info.validUntil)}`);
    lines.push(``, `Use this code at checkout.`);
    return lines.join("\n");
}

/// mailto deep link.
export function couponEmailUrl(info: CouponShareInfo, email?: string | null): string {
    const to = (email ?? "").trim();
    const subject = encodeURIComponent(`${info.brandName} coupon — ${info.name}`);
    const body = encodeURIComponent(couponMessage(info));
    return `mailto:${to}?subject=${subject}&body=${body}`;
}
