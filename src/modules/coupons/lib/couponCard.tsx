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
import { couponCardTitle, couponItemsText, couponLastDay, couponValueText } from "./couponShare";

/**
 * The coupon as a picture: the photo on top of a WhatsApp coupon message, and
 * Share with image / Download image on Coupons. 1200 × 628 (1.91 : 1) — WhatsApp
 * crops any other shape in the chat, which would cut the code.
 */
const SIZE = { width: 1200, height: 628 };
const RED = "#be123c";
const CUT = 20;
const TAG = "#fef08a";
const TAG_INK = "#713f12";

type CardData = { brand: string; big: string; small: string; items: string; code: string | null; minBill: string; validTill: string };

const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

/** A size at which the text stays on one line of `width`: long names shrink, never wrap. */
const fit = (text: string, size: number, width: number) => Math.min(size, Math.floor(width / (Math.max(text.length, 1) * 0.56)));

async function draw(d: CardData): Promise<ImageResponse> {
    const fonts = await loadSatoriFonts();
    const codeSize = d.code ? Math.min(92, Math.floor(1500 / Math.max(d.code.length, 8))) : 48;
    return new ImageResponse(
        (
            <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", background: RED, color: "#ffffff", fontFamily: `${SATORI_FONT_FAMILY}, sans-serif` }}>
                <div style={{ display: "flex", flexDirection: "column", padding: "28px 64px 0", height: 330 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 36 }}>
                        <div style={{ fontWeight: 700 }}>{d.brand}</div>
                        <div style={{ color: "#fecdd3" }}>Coupon</div>
                    </div>
                    <div style={{ display: "flex", fontSize: d.big.length > 14 ? 84 : 108, fontWeight: 700, lineHeight: 1.1, marginTop: 10 }}>{d.big}</div>
                    <div style={{ display: "flex", fontSize: fit(clip(d.small, 60), 46, 1072), color: "#ffe4e6", marginTop: 2 }}>{clip(d.small, 60)}</div>
                    <div style={{ display: "flex", alignSelf: "flex-start", background: TAG, color: TAG_INK, borderRadius: 12, padding: "6px 20px", fontSize: fit(clip(d.items, 64), 36, 1032), fontWeight: 700, marginTop: 12 }}>{clip(d.items, 64)}</div>
                </div>
                <div style={{ display: "flex", alignItems: "center", height: CUT * 2 }}>
                    <div style={{ width: CUT, height: CUT * 2, background: "#ffffff", borderTopRightRadius: CUT, borderBottomRightRadius: CUT }} />
                    <div style={{ flexGrow: 1, height: 0, borderTop: "4px dashed #fda4af", margin: "0 16px" }} />
                    <div style={{ width: CUT, height: CUT * 2, background: "#ffffff", borderTopLeftRadius: CUT, borderBottomLeftRadius: CUT }} />
                </div>
                <div style={{ display: "flex", flexDirection: "column", padding: "10px 64px 0" }}>
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: 164, background: "#ffffff", color: "#881337", borderRadius: 20 }}>
                        <div style={{ fontSize: 30, color: "#9f1239" }}>{d.code ? "Coupon code" : "No code needed"}</div>
                        <div style={{ fontSize: codeSize, fontWeight: 700, letterSpacing: d.code ? 6 : 0, lineHeight: 1.15 }}>{d.code ?? "Applies by itself"}</div>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 34, marginTop: 14 }}>
                        <div>{d.minBill}</div>
                        <div>{d.validTill}</div>
                    </div>
                </div>
            </div>
        ),
        { ...SIZE, ...(fonts.length ? { fonts } : {}) },
    );
}

type ListRow = { benefit: string; items: string; terms: string; code: string | null };

/** Several coupons in one picture, for the answer to "any discount?". */
async function drawList(brand: string, rows: ListRow[], more: number): Promise<ImageResponse> {
    const fonts = await loadSatoriFonts();
    // Fewer coupons, bigger letters: the picture is small on a phone.
    const k = rows.length <= 2 ? 1.35 : rows.length === 3 ? 1.12 : 0.88;
    return new ImageResponse(
        (
            <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", background: RED, color: "#ffffff", padding: "20px 32px 22px", fontFamily: `${SATORI_FONT_FAMILY}, sans-serif` }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 34 }}>
                    <div style={{ fontWeight: 700 }}>{brand}</div>
                    <div style={{ color: "#fecdd3" }}>{more > 0 ? `and ${more} more in the app` : "Offers for you"}</div>
                </div>
                {rows.map((r, i) => (
                    <div key={i} style={{ display: "flex", flexGrow: 1, flexBasis: 0, alignItems: "center", justifyContent: "space-between", background: "#ffffff", color: "#881337", borderRadius: 16, marginTop: 10, padding: "0 24px" }}>
                        <div style={{ display: "flex", flexDirection: "column", maxWidth: 780 }}>
                            <div style={{ display: "flex", fontSize: fit(clip(r.benefit, 48), 42 * k, 780), fontWeight: 700, lineHeight: 1.1 }}>{clip(r.benefit, 48)}</div>
                            <div style={{ display: "flex", alignSelf: "flex-start", background: TAG, color: TAG_INK, borderRadius: 8, padding: "2px 12px", fontSize: fit(clip(r.items, 56), 30 * k, 756), fontWeight: 700, margin: "5px 0" }}>{clip(r.items, 56)}</div>
                            <div style={{ display: "flex", fontSize: fit(r.terms, 27 * k, 780), color: "#9f1239", lineHeight: 1.1 }}>{r.terms}</div>
                        </div>
                        <div style={{ display: "flex", ...(r.code ? { border: "3px dashed #be123c" } : {}), borderRadius: 10, padding: "8px 16px", fontSize: r.code ? Math.min(46 * k, 420 / Math.max(r.code.length, 6)) : 26 * k, fontWeight: 700 }}>{r.code ?? "No code needed"}</div>
                    </div>
                ))}
            </div>
        ),
        { ...SIZE, ...(fonts.length ? { fonts } : {}) },
    );
}

const named = { select: { name: true } };
const cardSelect = {
    id: true, code: true, createdAt: true, updatedAt: true, type: true,
    percentOff: true, maxDiscountAmt: true, flatAmt: true, setPriceAmt: true, buyQty: true, getQty: true, freeQty: true, freeDiscountPct: true,
    freeProduct: { select: { name: true } }, buyProduct: { select: { name: true } },
    minBillValue: true, endsAt: true, channels: true,
    rules: { orderBy: { id: "asc" }, select: { kind: true, product: named, brand: named, group: named, category: named } },
} satisfies Prisma.CouponSelect;

/** The card of one coupon; null = no such coupon. */
export async function couponCard(id: number): Promise<ImageResponse | null> {
    const [c] = await Promise.all([prisma.coupon.findUnique({ where: { id }, select: cardSelect }), loadCurrencySymbol()]);
    if (!c) return null;
    const min = Number(c.minBillValue ?? 0);
    return draw({
        brand: getOrganisation().brandName,
        ...couponCardTitle(c),
        items: couponItemsText(c),
        code: c.code,
        minBill: min > 0 ? `Minimum bill ${formatInrLoose(min)}` : "No minimum bill",
        validTill: c.endsAt ? `Valid till ${couponLastDay(c.endsAt)}` : "No end date",
    });
}

/** A made-up coupon — Meta's reviewer, the test send and the Templates preview. */
export function sampleCouponCard(): Promise<ImageResponse> {
    return draw({ brand: COMPANY_DETAILS.brandName, big: "10% off", small: "up to ₹500", items: "Only on Printers, CCTV Cameras", code: "SAVE10", minBill: "Minimum bill ₹2,000", validTill: "Valid till 31 Dec 2026" });
}

/** Several coupons in one picture, in the given order. */
async function couponListCard(ids: number[], more: number): Promise<ImageResponse> {
    const [rows] = await Promise.all([prisma.coupon.findMany({ where: { id: { in: ids } }, select: cardSelect }), loadCurrencySymbol()]);
    const byId = new Map(rows.map((r) => [r.id, r]));
    return drawList(getOrganisation().brandName, ids.flatMap((id) => {
        const c = byId.get(id);
        if (!c) return [];
        const min = Number(c.minBillValue ?? 0);
        return [{
            benefit: couponValueText(c), items: couponItemsText(c), code: c.code,
            terms: [
                min > 0 ? `Min bill ${formatInrLoose(min)}` : "No minimum bill",
                c.endsAt && `Till ${couponLastDay(c.endsAt)}`,
                c.channels === "POS" ? "Shop counter only" : c.channels === "SHOP" ? "Website or app only" : null,
            ].filter(Boolean).join(" · "),
        }];
    }), more);
}

function sampleListCard(): Promise<ImageResponse> {
    return drawList(COMPANY_DETAILS.brandName, [
        { benefit: "10% off up to ₹500", items: "Only on Printers, CCTV Cameras", terms: "Min bill ₹2,000 · Till 31 Dec 2026", code: "SAVE10" },
        { benefit: "₹200 off", items: "On all items", terms: "Min bill ₹3,000 · Website or app only", code: "FLAT200" },
        { benefit: "5% off", items: "All items except Laptops", terms: "No minimum bill", code: "SAVE5" },
    ], 0);
}

// ── The public link WhatsApp fetches the picture from ───────────────────────
// <id>-<check>. The check comes from the coupon's own row, so private codes
// cannot be read by counting ids up, and the office, the shop site and every
// counter agree on it without sharing a secret (a signed link broke the UPI QR
// once — see upiPayLink.ts).

type LinkRow = { id: number; code: string | null; createdAt: Date; updatedAt: Date };
const CARD_BASE = `${COMPANY_DETAILS.sites.shop}/portal/coupon-card/`;

const check = (c: Omit<LinkRow, "updatedAt">) =>
    createHash("sha256").update(`${c.id}:${c.code ?? ""}:${c.createdAt.getTime()}`).digest("hex").slice(0, 24);

/** `v` changes on every edit, so WhatsApp never shows an older picture. */
export const couponCardUrl = (c: LinkRow) => `${CARD_BASE}${c.id}-${check(c)}?v=${c.updatedAt.getTime()}`;
export const SAMPLE_CARD_URL = `${CARD_BASE}sample`;

/** Most coupons one list picture can show and still be read on a phone. */
const LIST_CARD_MAX = 4;
const listCheck = (rows: LinkRow[], more: number) =>
    createHash("sha256").update(`${rows.map(check).join()}:${more}`).digest("hex").slice(0, 24);

async function linkRows(ids: number[]): Promise<LinkRow[]> {
    const found = await prisma.coupon.findMany({ where: { id: { in: ids } }, select: { id: true, code: true, createdAt: true, updatedAt: true } });
    const rows = new Map(found.map((r) => [r.id, r]));
    return ids.flatMap((id) => rows.get(id) ?? []);
}

/** One picture of these coupons: the first LIST_CARD_MAX, the rest are counted. */
export async function couponListCardUrl(allIds: number[]): Promise<string | null> {
    const rows = await linkRows(allIds.slice(0, LIST_CARD_MAX));
    if (rows.length === 0) return null;
    const more = allIds.length - rows.length;
    return `${CARD_BASE}list-${rows.map((r) => r.id).join(".")}-${more}-${listCheck(rows, more)}?v=${Math.max(...rows.map((r) => r.updatedAt.getTime()))}`;
}

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** The picture behind a link; null when the link is not one of ours. */
export async function cardForLink(link: string): Promise<ImageResponse | null> {
    if (link === "sample") return sampleCouponCard();
    if (link === "sample-list") return sampleListCard();
    const one = /^(\d{1,9})-([0-9a-f]{24})$/.exec(link);
    if (one) {
        const [row] = await linkRows([Number(one[1])]);
        return row && same(check(row), one[2]) ? couponCard(row.id) : null;
    }
    const list = /^list-(\d{1,9}(?:\.\d{1,9}){0,3})-(\d{1,4})-([0-9a-f]{24})$/.exec(link);
    if (!list) return null;
    const ids = list[1].split(".").map(Number), more = Number(list[2]);
    const rows = await linkRows(ids);
    return rows.length === ids.length && same(listCheck(rows, more), list[3]) ? couponListCard(ids, more) : null;
}
