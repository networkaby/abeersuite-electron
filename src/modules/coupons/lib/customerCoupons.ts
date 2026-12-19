import "server-only";
import { unstable_cache } from "next/cache";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { couponItemsText, couponValueText } from "./couponShare";

/** One live coupon a customer can be told about — plain data, safe to cache. */
export type CustomerCoupon = {
    id: number;
    /** Null when the offer has no code to type. */
    code: string | null;
    /** Applies by itself; its code, if any, works too. */
    auto: boolean;
    name: string;
    benefit: string;
    /** What it works on: "Only on Printers", "On all items". */
    items: string;
    description: string | null;
    channels: "POS" | "SHOP" | "BOTH";
    minBill: number | null;
    endsAt: string | null;
    /** Issued to this customer. */
    mine: boolean;
    usesLeft: number | null;
    eligibility: "ANY" | "NEW" | "RETURNING";
};

const named = { select: { name: true } };

async function compute(accountId: number | null): Promise<CustomerCoupon[]> {
    const now = new Date();
    const rows = await prisma.coupon.findMany({
        where: {
            isActive: true,
            AND: [
                { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
                { OR: [{ endsAt: null }, { endsAt: { gte: now } }] },
                // Public offers, or ones issued to this customer. A private code is
                // shared by hand — never listed.
                { OR: [{ ownerAccountId: null, isPrivate: false }, ...(accountId != null ? [{ ownerAccountId: accountId }] : [])] },
            ],
        },
        orderBy: [{ endsAt: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }],
        select: {
            id: true, code: true, name: true, description: true, type: true, applyMode: true, channels: true,
            percentOff: true, maxDiscountAmt: true, flatAmt: true, setPriceAmt: true, freeQty: true, freeDiscountPct: true,
            buyQty: true, getQty: true, freeProduct: { select: { name: true } }, buyProduct: { select: { name: true } },
            minBillValue: true, endsAt: true, ownerAccountId: true, eligibility: true,
            totalUsageLimit: true, perCustomerLimit: true,
            rules: { orderBy: { id: "asc" }, select: { kind: true, product: named, brand: named, group: named, category: named } },
        },
    });
    if (rows.length === 0) return [];

    // Redemptions (not reversed) — all of them for the total cap, this customer's for their own cap.
    const couponId = { in: rows.map((r) => r.id) };
    const [total, mine] = await Promise.all([
        prisma.couponRedemption.groupBy({ by: ["couponId"], where: { couponId, reversedAt: null }, _count: true }),
        accountId == null ? [] : prisma.couponRedemption.groupBy({ by: ["couponId"], where: { couponId, accountId, reversedAt: null }, _count: true }),
    ]);
    const usedAll = new Map(total.map((t) => [t.couponId, t._count]));
    const usedMine = new Map(mine.map((t) => [t.couponId, t._count]));

    return rows.flatMap((c) => {
        if (c.totalUsageLimit != null && (usedAll.get(c.id) ?? 0) >= c.totalUsageLimit) return [];
        const usesLeft = c.perCustomerLimit != null ? c.perCustomerLimit - (usedMine.get(c.id) ?? 0) : null;
        if (usesLeft != null && usesLeft <= 0) return [];
        return [{
            id: c.id,
            code: c.code,
            auto: c.applyMode === "AUTO",
            name: c.name,
            benefit: couponValueText(c),
            items: couponItemsText(c),
            description: c.description,
            channels: c.channels,
            minBill: c.minBillValue == null ? null : Number(c.minBillValue),
            endsAt: c.endsAt?.toISOString() ?? null,
            mine: accountId != null && c.ownerAccountId === accountId,
            usesLeft,
            eligibility: c.eligibility,
        }];
    });
}

/**
 * Every live coupon for a customer: public ones plus their own, in their dates,
 * with uses left, POS and shop alike. Null = a number we do not know yet. Kept a
 * minute per customer. Read by My Coupons (portal, app) and the WhatsApp offer reply.
 */
export const loadCustomerCoupons = unstable_cache(compute, ["customer:coupons:v2"], { revalidate: 60 });
