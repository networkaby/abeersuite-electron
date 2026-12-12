// ── Voucher arithmetic ────────────────────────────────────────────────────────
//
// The pure maths behind a bill: per-line amounts, voucher totals, and the GST
// rate shipping inherits. Split out of stock.ts so the POS screens can import it
// WITHOUT dragging the server in — stock.ts reaches accountancy/balance.ts, which
// reaches the counter release guard, which reaches `fs` and Prisma. Turbopack
// merged that whole chain into the browser chunk and the build refused it.
//
// Nothing here touches the database, the filesystem or Prisma. Keep it that way:
// this file is imported by client components.

import { round2 } from "@/shared/lib/format";

export type VoucherLineInput = {
    quantity: number;
    rate: number;
    discountPct: number;
    discountAmt: number;
    taxRate: number;
};

/**
 * Compute per-line amounts: discountAmt, taxAmount, amount.
 *
 * Rounds discountAmt / taxAmount / amount to 2dp (paise) at each stage —
 * same convention the line-entry UI uses when it stores a typed/derived
 * taxAmount via `.toFixed(2)`. Without this, a tax-inclusive rate that
 * doesn't divide evenly (e.g. ₹2100 incl. 18% → ₹1779.661016...) carries
 * float precision past 2dp, and the server's re-derived total drifts a
 * paisa or two from the client's rounded-per-line total — tripping the
 * tenders-sum-must-match-total check on an otherwise-correct invoice.
 */
export function calcLineTotals(l: VoucherLineInput): {
    discountAmt: number;
    taxAmount: number;
    amount: number;
} {
    const gross = l.quantity * l.rate;
    const discAmt = round2(l.discountAmt > 0 ? l.discountAmt : gross * (l.discountPct / 100));
    const taxable = gross - discAmt;
    const taxAmount = round2(taxable * (l.taxRate / 100));
    const amount = round2(taxable + taxAmount);
    return { discountAmt: discAmt, taxAmount, amount };
}

/**
 * A line's whole pre-tax discount when it may sit in a bundle (owner, 2026-11-30):
 * the bundle discount comes off first, then staff's own discount on top — a ₹
 * amount as typed, else the % of what is left after the bundle discount.
 * With no bundle discount this is exactly what calcLineTotals would take.
 */
export function lineDiscountWithBundle(l: {
    quantity: number;
    rate: number;
    discountPct?: number | null;
    discountAmt?: number | null;
    bundleDiscountAmt?: number | null;
}): number {
    const bundle = Number(l.bundleDiscountAmt) || 0;
    const own = Number(l.discountAmt) || 0;
    const afterBundle = Math.max(0, l.quantity * l.rate - bundle);
    const extra = own > 0 ? own : round2(afterBundle * ((Number(l.discountPct) || 0) / 100));
    return round2(bundle + extra);
}

/** The exact pre-tax rate a saved line was totalled from.
 *
 * The rate column keeps 2 decimals, but a line typed at a GST-inclusive price
 * (60 × ₹20 at 18%) was totalled from the exact rate (₹16.949…): saved rate
 * ₹16.95, saved amount ₹1,200. Recomputing from the rounded rate gives ₹1,200.06.
 * Rebuilt from the saved amount instead (amount = (qty × rate − disc) × (1 + GST%)),
 * so a line re-totalled on Convert or on an edit comes out to the paisa it was
 * billed at. No quantity → the saved rate as it is. */
export function exactLineRate(l: { quantity: unknown; rate: unknown; amount: unknown; taxRate: unknown; discountAmt?: unknown }): number {
    const qty = Number(l.quantity);
    if (!(qty > 0)) return Number(l.rate);
    return (Number(l.amount) / (1 + Number(l.taxRate) / 100) + Number(l.discountAmt ?? 0)) / qty;
}

/** Compute voucher-level totals from computed lines.
 *
 * `chargesNet` is the signed sum of additional GL legs (the "+ Add Account"
 * rows below the items table — packing income, service charges, etc.).
 * Positive amounts increase the bill on sale-side / our payment on
 * purchase-side; negative amounts decrease it. See InvVoucherCharge in
 * inventory.prisma for the direction convention.
 */
export function calcVoucherTotals(
    lines: { amount: number; taxAmount: number }[],
    shippingAmt = 0,
    discountAmt = 0,
    roundOff = 0,
    chargesNet = 0,
): { subtotal: number; taxAmount: number; totalAmount: number } {
    const subtotal = round2(lines.reduce((s, l) => s + l.amount, 0));
    const taxAmount = round2(lines.reduce((s, l) => s + l.taxAmount, 0));
    const totalAmount = round2(subtotal + shippingAmt - discountAmt + roundOff + chargesNet);
    return { subtotal, taxAmount, totalAmount };
}

// ── Shipping GST rate (composite-supply rule) ─────────────────────────────────

/** GST rate (%) the shipping charge inherits from the bill's lines.
 *
 * Freight charged by the seller is part of the value of supply (CGST Act
 * §15(2)(c)), taxed at the principal supply's rate. Principal = the rate
 * group holding MORE than 50% of the bill's pre-tax, pre-discount value
 * (`qty × unitPrice`); a truly mixed bill (no group crosses 50%, ties
 * included) falls back to the highest rate on the bill.
 *
 * Callers pass GOODS lines; a service-only bill passes its service lines
 * instead (same rule over service rates). Client and server both use this
 * helper so the displayed hint and the posted tax never drift.
 * Empty input → 0 (nothing to inherit — e.g. an all-exempt bill stays 0%).
 */
export function resolveShippingGstRate(
    lines: { value: number; taxRate: number }[],
): number {
    const totalValue = lines.reduce((s, l) => s + Math.max(0, l.value), 0);
    if (totalValue <= 0) return 0;
    const byRate = new Map<number, number>();
    for (const l of lines) {
        byRate.set(l.taxRate, (byRate.get(l.taxRate) ?? 0) + Math.max(0, l.value));
    }
    let maxRate = 0;
    for (const [rate, value] of byRate) {
        if (value / totalValue > 0.5) return rate;   // dominant principal supply
        if (rate > maxRate) maxRate = rate;
    }
    return maxRate;                                   // mixed bill → highest rate
}

// ── Shipping GST on office vouchers ───────────────────────────────────────────
//
// The saved shape is the POS one: `shippingAmt` is GROSS (GST included) and
// `shippingTaxAmt` is the GST inside it; the GL posts the net to Freight /
// Shipping Income and the GST to the tax ledgers. The office form types the
// amount BEFORE GST and picks a rate, so it converts both ways with these.

/** The GST % rates the office Shipping row offers. */
export const SHIPPING_GST_RATES = [0, 5, 12, 18, 28, 40] as const;

/** A sane GST %: a finite number in 0–100, else null. */
export function cleanShippingGstRate(rate: unknown): number | null {
    const n = typeof rate === "string" ? Number(rate) : rate;
    return typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 100 ? n : null;
}

/** Amount before GST + rate → the gross the bill carries. */
export function shippingGrossFromNet(net: number, rate: number): number {
    return round2(net * (1 + rate / 100));
}

/** The GST inside a gross shipping amount at `rate` %. */
export function shippingTaxFromGross(gross: number, rate: number): number {
    if (gross <= 0 || rate <= 0) return 0;
    return round2((gross * rate) / (100 + rate));
}

/** The rate a saved voucher's shipping carries (0 when it has no GST). The
 *  paisa rounding of the saved tax can put it a hair off its slab (POS ₹100 at
 *  18% saves 15.25 → 17.99%), so a value within 0.1 of an offered rate snaps
 *  to it. */
export function shippingRateFromSaved(gross: number, tax: number): number {
    const net = gross - tax;
    if (tax <= 0 || net <= 0) return 0;
    const raw = (tax / net) * 100;
    const slab = SHIPPING_GST_RATES.find((r) => Math.abs(r - raw) < 0.1);
    return slab ?? round2(raw);
}

// ── GST on "+ Add Account" charge rows ────────────────────────────────────────
//
// Saved the way a service row is (serviceCharges.ts): `amount` is the figure
// BEFORE GST, `taxRate` the %, `taxAmount` the GST on top. The GL posts the
// amount to the row's ledger and the GST to the tax ledgers. The rates offered
// are the Shipping row's (SHIPPING_GST_RATES); cleanShippingGstRate checks one.
// The form and the server split a row with the SAME function, so the total the
// operator reads is the total that posts, to the paisa.

/** GST on a charge row's amount-before-GST, rounded to the paisa. Signed: a
 *  negative (opposite-side) row carries negative GST. */
export function chargeGst(net: number, rate: number): number {
    return rate > 0 && Number.isFinite(net) ? round2((net * rate) / 100) : 0;
}

/** A charge row as typed → amount before GST, GST, total. With `inclusive`
 *  the typed figure IS the total and the GST inside it is taken out (the
 *  shipping way), so the total never moves off what was typed. */
export function chargeRowFromTyped(typed: number, rate: number, inclusive: boolean): { net: number; tax: number; total: number } {
    if (!Number.isFinite(typed)) return { net: 0, tax: 0, total: 0 };
    if (inclusive && rate > 0) {
        const tax = round2((typed * rate) / (100 + rate));
        return { net: round2(typed - tax), tax, total: round2(typed) };
    }
    const tax = chargeGst(typed, rate);
    return { net: typed, tax, total: round2(typed + tax) };
}

/** A charge row with its GST worked out here, never taken from the browser:
 *  any `taxAmount` sent is dropped and rebuilt from the rate. `taxIncluded`
 *  says the amount sent is the total ("Price includes tax"); the row comes
 *  back holding the amount before GST either way. No valid rate (or
 *  `allowGst` false) → no GST. */
export function withChargeGst<T extends { amount: number; taxRate?: unknown; taxAmount?: unknown; taxIncluded?: unknown }>(
    row: T,
    allowGst = true,
): Omit<T, "taxRate" | "taxAmount" | "taxIncluded"> & { taxRate?: number; taxAmount?: number } {
    const { taxRate, taxAmount: _tax, taxIncluded, ...rest } = row;
    void _tax;
    const rate = allowGst ? (cleanShippingGstRate(taxRate) ?? 0) : 0;
    if (rate <= 0) return rest;
    const split = chargeRowFromTyped(Number(row.amount), rate, taxIncluded === true);
    return { ...rest, amount: split.net, taxRate: rate, taxAmount: split.tax };
}
