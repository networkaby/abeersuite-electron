import { prisma } from "@/shared/lib/prisma/prismaClient";
import { readSettlement } from "@/shared/lib/accountancy/settlement";
import { shippingRateFromSaved } from "@/modules/inventory/lib/voucherMath";

// ─────────────────────────────────────────────────────────────────────────────
// Every taxed supply on the posted trade vouchers of a period, as flat rows —
// the ONE source the GST Summary, HSN Summary and GST Liability read, so they
// can never disagree with each other.
//
// It covers what the tax ledgers are posted from (postInvVoucher):
//   • item lines                      (VoucherInventoryLine)
//   • service rows and "+ Add Account" charge rows with GST (settlementJson)
//   • the GST inside shipping         (VoucherDetail.shippingTaxAmt — POS works
//                                      it out itself, the office form has a box)
// Outward = Sale + POS + Online invoice, inward = Purchase; a return of either
// comes in NEGATIVE, netted into its rate.
//
// A rate is read from the bill itself (line, service row, charge row), never
// from today's master, so an old bill keeps the rate it was billed at. A row
// saved without its rate (older charge rows, shipping) has it worked back from
// its amount and GST, snapped to the slab.
// ─────────────────────────────────────────────────────────────────────────────

export type GstDirection = "OUTWARD" | "INWARD";

const TYPES: Record<GstDirection, { plus: string[]; minus: string[] }> = {
    OUTWARD: { plus: ["SALE", "POS", "ONLINE_INVOICE"], minus: ["SALE_RETURN"] },
    INWARD:  { plus: ["PURCHASE"],                      minus: ["PURCHASE_RETURN"] },
};

export type GstRowKind = "ITEM" | "SERVICE" | "SHIPPING" | "CHARGE";

export type GstRow = {
    voucherId: number;
    /** A return — its figures below are already negative. */
    isReturn:  boolean;
    kind:      GstRowKind;
    /** HSN for an item, SAC for a service (Settings → Services, today's
     *  code), null for shipping / other charges or a code not yet filled in. */
    hsn:       string | null;
    serviceId: number | null;
    name:      string | null;
    rate:      number;
    taxable:   number;
    tax:       number;
    quantity:  number;
};

/** The rate a row carries: its saved one, else worked back from amount + GST. */
function rateOf(saved: number | null | undefined, net: number, tax: number): number {
    if (saved != null && Number.isFinite(Number(saved))) return Number(saved);
    return shippingRateFromSaved(Math.abs(net) + Math.abs(tax), Math.abs(tax));
}

export async function gstReportRows(direction: GstDirection, from: Date, to: Date): Promise<GstRow[]> {
    const { plus, minus } = TYPES[direction];
    const vouchers = await prisma.universalVoucher.findMany({
        where: {
            type:   { in: [...plus, ...minus] },
            status: "POSTED",
            date:   { gte: from, lte: to },
        },
        select: {
            id:   true,
            type: true,
            inventoryLines: {
                select: {
                    taxRate: true, taxAmount: true, amount: true, quantity: true,
                    product: { select: { hsnCode: true, name: true } },
                },
            },
            voucherDetail: { select: { shippingAmt: true, shippingTaxAmt: true, settlementJson: true } },
        },
    });

    const rows: GstRow[] = [];
    for (const v of vouchers) {
        const isReturn = minus.includes(v.type);
        const sign = isReturn ? -1 : 1;
        const base = { voucherId: v.id, isReturn };

        for (const l of v.inventoryLines) {
            const tax = Number(l.taxAmount);
            rows.push({
                ...base, kind: "ITEM",
                hsn: l.product.hsnCode?.trim() || null, serviceId: null, name: l.product.name,
                rate: Number(l.taxRate ?? 0),
                taxable: sign * (Number(l.amount) - tax),   // amount = taxable + tax
                tax: sign * tax,
                quantity: sign * Number(l.quantity),
            });
        }

        const d = v.voucherDetail;
        if (!d) continue;

        // Services always count (a 0% service is still a supply); any other
        // charge row only when it carries GST — loyalty, coupon, packing and
        // the like are not supplies of their own.
        for (const c of readSettlement(d.settlementJson).charges) {
            const net = Number(c.amount);
            const tax = Number(c.taxAmount ?? 0);
            const isService = c.serviceId != null;
            if (!isService && Math.abs(tax) < 0.005) continue;
            rows.push({
                ...base, kind: isService ? "SERVICE" : "CHARGE",
                hsn: null, serviceId: c.serviceId ?? null,
                name: isService ? (c.serviceName ?? null) : (c.description ?? null),
                rate: rateOf(c.taxRate, net, tax),
                taxable: sign * net,
                tax: sign * tax,
                quantity: isService ? sign * Number(c.quantity ?? 1) : 0,
            });
        }

        const shipTax = Number(d.shippingTaxAmt ?? 0);
        if (Math.abs(shipTax) >= 0.005) {
            const gross = Number(d.shippingAmt);
            rows.push({
                ...base, kind: "SHIPPING", hsn: null, serviceId: null, name: "Shipping",
                rate: shippingRateFromSaved(gross, shipTax),
                taxable: sign * (gross - shipTax),
                tax: sign * shipTax,
                quantity: 0,
            });
        }
    }

    // A service's SAC lives on its catalogue row — one small read for the
    // services this period actually billed.
    const serviceIds = [...new Set(rows.flatMap((r) => (r.serviceId != null ? [r.serviceId] : [])))];
    if (serviceIds.length > 0) {
        const sac = new Map((await prisma.posService.findMany({
            where:  { id: { in: serviceIds } },
            select: { id: true, sacCode: true },
        })).map((s) => [s.id, s.sacCode?.trim() || null]));
        for (const r of rows) if (r.serviceId != null) r.hsn = sac.get(r.serviceId) ?? null;
    }
    return rows;
}
