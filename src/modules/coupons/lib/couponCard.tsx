import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { ImageResponse } from "next/og";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { COMPANY_DETAILS } from "@/shared/lib/constants/companyDetails";
import { formatInrLoose } from "@/shared/lib/format/moneyInr";
import { loadCurrencySymbol } from "@/shared/lib/format/currencySymbol.server";
import { getOrganisation } from "@/shared/lib/org/getOrganisation";
import { SATORI_FONT_FAMILY, loadSatoriFonts } from "@/shared/lib/print/satoriFonts";
import { couponCardTitle, couponLastDay } from "./couponShare";

/**
 * The coupon as a picture: the photo on top of a WhatsApp coupon message, and
 * Share with image / Download image on Coupons. 1200 × 628 (1.91 : 1) — WhatsApp
 * crops any other shape in the chat, which would cut the code.
 */
const SIZE = { width: 1200, height: 628 };
const RED = "#be123c";
const CUT = 22;

type CardData = { brand: string; big: string; small: string; code: string | null; minBill: string; validTill: string };

const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

async function draw(d: CardData): Promise<ImageResponse> {
    const fonts = await loadSatoriFonts();
    const codeSize = d.code ? Math.min(92, Math.floor(1500 / Math.max(d.code.length, 8))) : 48;
    return new ImageResponse(
        (
            <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", background: RED, color: "#ffffff", fontFamily: `${SATORI_FONT_FAMILY}, sans-serif` }}>
                <div style={{ display: "flex", flexDirection: "column", padding: "36px 64px 0", height: 300 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 36 }}>
                        <div style={{ fontWeight: 700 }}>{d.brand}</div>
                        <div style={{ color: "#fecdd3" }}>Coupon</div>
                    </div>
                    <div style={{ display: "flex", fontSize: d.big.length > 14 ? 88 : 124, fontWeight: 700, lineHeight: 1.1, marginTop: 22 }}>{d.big}</div>
                    <div style={{ display: "flex", fontSize: d.small.length > 34 ? 36 : 46, color: "#ffe4e6", marginTop: 4 }}>{clip(d.small, 60)}</div>
                </div>
                <div style={{ display: "flex", alignItems: "center", height: CUT * 2 }}>
                    <div style={{ width: CUT, height: CUT * 2, background: "#ffffff", borderTopRightRadius: CUT, borderBottomRightRadius: CUT }} />
                    <div style={{ flexGrow: 1, height: 0, borderTop: "4px dashed #fda4af", margin: "0 16px" }} />
                    <div style={{ width: CUT, height: CUT * 2, background: "#ffffff", borderTopLeftRadius: CUT, borderBottomLeftRadius: CUT }} />
                </div>
                <div style={{ display: "flex", flexDirection: "column", padding: "16px 64px 0" }}>
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: 172, background: "#ffffff", color: "#881337", borderRadius: 20 }}>
                        <div style={{ fontSize: 30, color: "#9f1239" }}>{d.code ? "Coupon code" : "No code needed"}</div>
                        <div style={{ fontSize: codeSize, fontWeight: 700, letterSpacing: d.code ? 6 : 0, lineHeight: 1.15 }}>{d.code ?? "Applies by itself"}</div>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 34, marginTop: 20 }}>
                        <div>{d.minBill}</div>
                        <div>{d.validTill}</div>
                    </div>
                </div>
            </div>
        ),
        { ...SIZE, ...(fonts.length ? { fonts } : {}) },
    );
}

const cardSelect = {
    id: true, code: true, createdAt: true, updatedAt: true, type: true,
    percentOff: true, maxDiscountAmt: true, flatAmt: true, setPriceAmt: true, buyQty: true, getQty: true, freeQty: true, freeDiscountPct: true,
    freeProduct: { select: { name: true } }, buyProduct: { select: { name: true } },
    minBillValue: true, endsAt: true,
} satisfies Prisma.CouponSelect;

/** The card of one coupon; null = no such coupon. */
export async function couponCard(id: number): Promise<ImageResponse | null> {
    const [c] = await Promise.all([prisma.coupon.findUnique({ where: { id }, select: cardSelect }), loadCurrencySymbol()]);
    if (!c) return null;
    const min = Number(c.minBillValue ?? 0);
    return draw({
        brand: getOrganisation().brandName,
        ...couponCardTitle(c),
        code: c.code,
        minBill: min > 0 ? `Minimum bill ${formatInrLoose(min)}` : "No minimum bill",
        validTill: c.endsAt ? `Valid till ${couponLastDay(c.endsAt)}` : "No end date",
    });
}

/** A made-up coupon — Meta's reviewer, the test send and the Templates preview. */
export function sampleCouponCard(): Promise<ImageResponse> {
    return draw({ brand: COMPANY_DETAILS.brandName, big: "10% off", small: "up to ₹500", code: "SAVE10", minBill: "Minimum bill ₹2,000", validTill: "Valid till 31 Dec 2026" });
}

// ── The public link WhatsApp fetches the picture from ───────────────────────
// <id>-<check>. The check comes from the coupon's own row, so private codes
// cannot be read by counting ids up, and the office, the shop site and every
// counter agree on it without sharing a secret (a signed link broke the UPI QR
// once — see upiPayLink.ts).

type LinkRow = { id: number; code: string | null; createdAt: Date; updatedAt: Date };
export const SAMPLE_CARD_CODE = "sample";
const CARD_BASE = `${COMPANY_DETAILS.sites.shop}/portal/coupon-card/`;

const check = (c: Omit<LinkRow, "updatedAt">) =>
    createHash("sha256").update(`${c.id}:${c.code ?? ""}:${c.createdAt.getTime()}`).digest("hex").slice(0, 24);

/** `v` changes on every edit, so WhatsApp never shows an older picture. */
export const couponCardUrl = (c: LinkRow) => `${CARD_BASE}${c.id}-${check(c)}?v=${c.updatedAt.getTime()}`;
export const SAMPLE_CARD_URL = `${CARD_BASE}${SAMPLE_CARD_CODE}`;

/** The coupon id behind a link; null when the link is not one of ours. */
export async function couponIdFromCardCode(code: string): Promise<number | null> {
    const m = /^(\d{1,9})-([0-9a-f]{24})$/.exec(code);
    if (!m) return null;
    const c = await prisma.coupon.findUnique({ where: { id: Number(m[1]) }, select: { id: true, code: true, createdAt: true } });
    return c && timingSafeEqual(Buffer.from(check(c)), Buffer.from(m[2])) ? c.id : null;
}
