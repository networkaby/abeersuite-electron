// Pure builders for sharing a COUPON over WhatsApp / email — mirrors
// giftCardShare. No DB, no React (client-safe). WhatsApp/email have no media-via-
// link API, so the image is delivered separately (clipboard / share sheet); these
// just carry the text. Only coupons WITH a code are shareable.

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

/// The shared human-readable message body used by every channel.
export function couponMessage(info: CouponShareInfo, whatsapp = false): string {
    const lines = [
        `🎟️ ${info.brandName} coupon — ${info.name}`,
        ``,
        info.value,
        // Stars are WhatsApp's bold; an email would show them as typed.
        `🎟️ CODE: ${whatsapp ? `*${info.code}*` : info.code}`,
    ];
    if (info.minBill && info.minBill > 0) lines.push(`Min bill: ${fmtINR(info.minBill)}`);
    if (info.validUntil) lines.push(`Valid till: ${couponLastDay(info.validUntil)}`);
    lines.push(``, `Use this code at checkout.`);
    return lines.join("\n");
}

/// wa.me deep link (opens app on mobile, WhatsApp Web/desktop on desktop).
export function couponWhatsappUrl(info: CouponShareInfo, phone?: string | null): string {
    const num = (phone ?? "").replace(/\D/g, "");
    return `https://wa.me/${num}?text=${encodeURIComponent(couponMessage(info, true))}`;
}

/// WhatsApp Web compose link with the message prefilled (image pasted separately).
export function couponWhatsappWebUrl(info: CouponShareInfo, phone?: string | null): string {
    const num = (phone ?? "").replace(/\D/g, "");
    const base = num ? `https://web.whatsapp.com/send?phone=${num}&text=` : "https://web.whatsapp.com/send?text=";
    return base + encodeURIComponent(couponMessage(info, true));
}

/// mailto deep link.
export function couponEmailUrl(info: CouponShareInfo, email?: string | null): string {
    const to = (email ?? "").trim();
    const subject = encodeURIComponent(`${info.brandName} coupon — ${info.name}`);
    const body = encodeURIComponent(couponMessage(info));
    return `mailto:${to}?subject=${subject}&body=${body}`;
}
