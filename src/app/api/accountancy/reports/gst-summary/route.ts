import { NextResponse } from "next/server";
import { requireAuth } from "@/shared/lib/auth/permissions";
import { parseRange } from "@/modules/accountancy/lib/period";
import { handleApiError } from "@/shared/lib/api";
import { gstReportRows } from "@/modules/accountancy/lib/gstReportRows";

// GET /api/accountancy/reports/gst-summary?from=YYYY-MM-DD&to=YYYY-MM-DD&direction=OUTWARD|INWARD
//   OUTWARD = Sale + POS + Online invoice − Sale returns   (output tax)
//   INWARD  = Purchase − Purchase returns                   (input tax, your ITC)
//
// Rate-wise. Items, services, GST-bearing charge rows and the GST inside
// shipping all count (gstReportRows — shared with HSN Summary), so the tax
// total matches the CGST/SGST/IGST ledgers. The GST Liability page reads this.
export async function GET(req: Request) {
    const { response } = await requireAuth();
    if (response) return response;

    const { searchParams } = new URL(req.url);
    const direction = searchParams.get("direction") === "INWARD" ? "INWARD" : "OUTWARD";
    const { from, to } = parseRange(searchParams);

    const invType = direction === "OUTWARD" ? "SALE" : "PURCHASE";

    try {
        const rows = await gstReportRows(direction, from, to);

        // Bucket by tax rate
        type Bucket = {
            rate:         number;
            taxableValue: number;   // before tax, returns netted
            taxAmount:    number;
            grossValue:   number;   // taxable + tax
            invoices:     Set<number>;
        };
        const map = new Map<number, Bucket>();
        for (const r of rows) {
            if (!map.has(r.rate)) {
                map.set(r.rate, { rate: r.rate, taxableValue: 0, taxAmount: 0, grossValue: 0, invoices: new Set() });
            }
            const b = map.get(r.rate)!;
            b.taxableValue += r.taxable;
            b.taxAmount    += r.tax;
            b.grossValue   += r.taxable + r.tax;
            // Invoices = the bills in this rate; a return is not one.
            if (!r.isReturn) b.invoices.add(r.voucherId);
        }

        const buckets = Array.from(map.values())
            .map((b) => ({
                rate:          b.rate,
                taxableValue:  b.taxableValue,
                taxAmount:     b.taxAmount,
                grossValue:    b.grossValue,
                invoiceCount:  b.invoices.size,
            }))
            .sort((a, b) => a.rate - b.rate);

        const totals = buckets.reduce(
            (s, b) => ({
                taxableValue: s.taxableValue + b.taxableValue,
                taxAmount:    s.taxAmount    + b.taxAmount,
                grossValue:   s.grossValue   + b.grossValue,
            }),
            { taxableValue: 0, taxAmount: 0, grossValue: 0 },
        );
        // Distinct bills — one carrying two rates is still one invoice (the old
        // sum of per-rate counts counted it twice).
        const invoiceCount = new Set(rows.filter((r) => !r.isReturn).map((r) => r.voucherId)).size;

        return NextResponse.json({
            from: from.toISOString(),
            to:   to.toISOString(),
            direction, invType,
            buckets, totals: { ...totals, invoiceCount },
        });
    } catch (e) {
        return handleApiError(e, "Failed to compute GST summary");
    }
}
