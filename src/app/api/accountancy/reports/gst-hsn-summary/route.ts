import { NextResponse } from "next/server";
import { requireAuth } from "@/shared/lib/auth/permissions";
import { parseRange } from "@/modules/accountancy/lib/period";
import { handleApiError } from "@/shared/lib/api";
import { gstReportRows } from "@/modules/accountancy/lib/gstReportRows";

// GET /api/accountancy/reports/gst-hsn-summary?from=YYYY-MM-DD&to=YYYY-MM-DD&direction=OUTWARD|INWARD
// HSN-wise rollup of the same rows the GST Summary reads (gstReportRows):
// items by their product's HSN, services by their SAC, then one bucket each
// for Shipping and Other charges (they carry no code). Returns are netted.
// Items with no HSN fall into "(no HSN)", services with no SAC into
// "(no SAC)", so the gap shows.
const NO_HSN = "(no HSN)";
const NO_SAC = "(no SAC)";
const SHIPPING = "Shipping";
const OTHER = "Other charges";
/** Buckets that are not a real code — listed after the codes. */
const UNCODED = [NO_HSN, NO_SAC, SHIPPING, OTHER];

export async function GET(req: Request) {
    const { response } = await requireAuth();
    if (response) return response;

    const { searchParams } = new URL(req.url);
    const direction = searchParams.get("direction") === "INWARD" ? "INWARD" : "OUTWARD";
    const { from, to } = parseRange(searchParams);

    const invType = direction === "OUTWARD" ? "SALE" : "PURCHASE";

    try {
        const rows = await gstReportRows(direction, from, to);

        type Bucket = {
            hsn:          string;
            taxRate:      number;
            taxableValue: number;
            taxAmount:    number;
            grossValue:   number;
            quantity:     number;
            sampleNames:  Set<string>;
            invoices:     Set<number>;
        };
        const map = new Map<string, Bucket>();

        for (const r of rows) {
            const hsn = r.kind === "ITEM" ? (r.hsn || NO_HSN)
                : r.kind === "SERVICE" ? (r.hsn || NO_SAC)
                : r.kind === "SHIPPING" ? SHIPPING
                : OTHER;
            const key = `${hsn}|${r.rate.toFixed(2)}`;
            if (!map.has(key)) {
                map.set(key, {
                    hsn, taxRate: r.rate,
                    taxableValue: 0, taxAmount: 0, grossValue: 0,
                    quantity: 0,
                    sampleNames: new Set(),
                    invoices:    new Set(),
                });
            }
            const b = map.get(key)!;
            b.taxableValue += r.taxable;
            b.taxAmount    += r.tax;
            b.grossValue   += r.taxable + r.tax;
            b.quantity     += r.quantity;
            if (!r.isReturn) b.invoices.add(r.voucherId);
            if (b.sampleNames.size < 3 && r.name) b.sampleNames.add(r.name);
        }

        const buckets = Array.from(map.values())
            .map((b) => ({
                hsn:          b.hsn,
                taxRate:      b.taxRate,
                taxableValue: b.taxableValue,
                taxAmount:    b.taxAmount,
                grossValue:   b.grossValue,
                quantity:     b.quantity,
                sampleNames:  Array.from(b.sampleNames),
                invoiceCount: b.invoices.size,
            }))
            .sort((a, b) => {
                // Real codes (-1) first, then the uncoded buckets in UNCODED order.
                return UNCODED.indexOf(a.hsn) - UNCODED.indexOf(b.hsn)
                    || a.hsn.localeCompare(b.hsn) || a.taxRate - b.taxRate;
            });

        const totals = buckets.reduce(
            (s, b) => ({
                taxableValue: s.taxableValue + b.taxableValue,
                taxAmount:    s.taxAmount    + b.taxAmount,
                grossValue:   s.grossValue   + b.grossValue,
                quantity:     s.quantity     + b.quantity,
            }),
            { taxableValue: 0, taxAmount: 0, grossValue: 0, quantity: 0 },
        );

        const noHsnCount = buckets
            .filter((b) => b.hsn === NO_HSN)
            .reduce((s, b) => s + b.invoiceCount, 0);

        return NextResponse.json({
            from: from.toISOString(),
            to:   to.toISOString(),
            direction, invType,
            buckets, totals, noHsnCount,
        });
    } catch (e) {
        return handleApiError(e, "Failed to compute HSN summary");
    }
}
