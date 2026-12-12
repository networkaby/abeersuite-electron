// Pluggable stock-valuation strategies. Single source of truth =
// `InvStockLedger` rows (every voucher inward, including PHYSICAL_STOCK which
// stamps a synthetic rate at post time) + opening master fields on
// `InvProduct` (treated as a synthetic first lot). The cached
// `InvProduct.costPaise` column was removed in PR 3 of noble-boole — every
// method derives unit cost from the ledger walk now.
//
// Methods (WEIGHTED_AVG / SIMPLE_AVG / MONTHLY_AVG retired 2026-12-12):
//   FIFO          — walk lots newest-first against on-hand qty; stock at 0 or
//                   below → the most recent inward rate
//   LAST_INWARD   — most recent inward lot's rate
//
// A sale return is not a cost lot: it comes back at the SELLING rate, so
// counting it would put the selling price into cost (see loadInwardLots).
//
// Cascading fallback (shared by every method):
//   method-empty → LAST_INWARD → openingRate → no-cost-basis (Needs Attention).

import { prisma } from "@/shared/lib/prisma/prismaClient";
import { toNumber } from "@/modules/accountancy/lib/balance";
import { loadLiveStockMap } from "@/modules/inventory/lib/liveStock";
import { COST_METHODS, DEFAULT_COST_METHOD, NON_COST_INWARD_TYPES, type CostMethodValue } from "@/shared/lib/constants/inventory";

export type ValuationMethod = CostMethodValue;

export const VALUATION_METHODS: readonly ValuationMethod[] = COST_METHODS;

/** The org default when OrgDefaults has no row yet (matches the schema default). */
export const DEFAULT_VALUATION_METHOD: ValuationMethod = DEFAULT_COST_METHOD;


export interface ProductValuation {
    productId: number;
    qty: number;
    /** ₹ per unit, method-dependent. 0 when cost basis unknown. */
    unitCost: number;
    /**
     * ₹ — qty × unitCost. NEGATIVE when stock is negative (Tally convention:
     * goods sold before their purchase was entered carry a negative value, so
     * `COGS = Opening + Purchases − Closing` stays true). 0 only when qty is 0
     * or no cost basis exists.
     */
    value: number;
    method: ValuationMethod;
    fallback?: "no-receipt-history" | "no-cost-basis";
}

export interface ProductMaster {
    id: number;
    stock: number | null;
}

/** One inward lot. `voucherId` = the spine voucher it came in on (null on the
 *  synthetic opening lot) — lets pricing tie the Costing page's shipping
 *  allocations to the exact purchase they belong to. */
export type InwardLot = { date: Date; id: number; voucherId: number | null; qty: number; rate: number };
type Lot = InwardLot;

/**
 * Fetch every inward lot for the given products. Returns:
 *   • All InvStockLedger rows with inQty > 0 from POSTED, non-deleted vouchers,
 *     except NON_COST_INWARD_TYPES (a sale return carries the selling rate).
 *     PHYSICAL_STOCK rows stamp a rate at post time, so they do count.
 *   • A synthetic first lot per product when openingStock > 0 && openingRate
 *     is set, sorted oldest-first by date.
 *
 * `asOf` caps the lot history at a date, so a report for a closed period prices
 * stock from the purchase history that existed THEN, not from purchases that
 * landed afterwards. Omit for the live (up-to-now) valuation.
 */
export async function loadInwardLots(productIds: number[], asOf?: Date, db: typeof prisma = prisma): Promise<Map<number, Lot[]>> {
    if (productIds.length === 0) return new Map();

    const [rows, masters] = await Promise.all([
        db.invStockLedger.findMany({
            where:   {
                productId: { in: productIds },
                inQty:     { gt: 0 },
                ...(asOf ? { date: { lte: asOf } } : {}),
                universalVoucher:   { status: "POSTED", type: { notIn: [...NON_COST_INWARD_TYPES] } },
            },
            select:  { id: true, productId: true, universalVoucherId: true, date: true, inQty: true, rate: true },
            orderBy: [{ date: "asc" }, { id: "asc" }],
        }),
        db.invProduct.findMany({
            where:  { id: { in: productIds } },
            select: { id: true, openingStock: true, openingRate: true, openingStockDate: true },
        }),
    ]);

    const map = new Map<number, Lot[]>();
    for (const r of rows) {
        const lot: Lot = {
            date: r.date,
            id:   r.id,
            voucherId: r.universalVoucherId,
            qty:  toNumber(r.inQty),
            rate: toNumber(r.rate),
        };
        const arr = map.get(r.productId);
        if (arr) arr.push(lot); else map.set(r.productId, [lot]);
    }

    for (const m of masters) {
        const openQty  = m.openingStock != null ? toNumber(m.openingStock) : 0;
        const openRate = m.openingRate != null ? toNumber(m.openingRate) : 0;
        if (!(openQty > 0) || !(openRate > 0)) continue;
        // Undated opening (the norm — openingStockDate is null on every product
        // today) counts from the beginning of time, so it survives any `asOf`.
        const openingDate = m.openingStockDate ?? new Date(0);
        if (asOf && openingDate > asOf) continue;
        const openingLot: Lot = {
            date: openingDate,
            id:   -1, // synthetic; never collides with InvStockLedger.id (positive)
            voucherId: null,
            qty:  openQty,
            rate: openRate,
        };
        const arr = map.get(m.id);
        if (arr) {
            // Keep oldest first; opening goes to the front when same/earlier date.
            arr.unshift(openingLot);
            arr.sort((a, b) => {
                const d = a.date.getTime() - b.date.getTime();
                return d !== 0 ? d : a.id - b.id;
            });
        } else {
            map.set(m.id, [openingLot]);
        }
    }
    return map;
}

/** Pull just the opening rate for a product (used as the lowest-level fallback). */
async function loadOpeningRates(productIds: number[], db: typeof prisma = prisma): Promise<Map<number, number>> {
    if (productIds.length === 0) return new Map();
    const masters = await db.invProduct.findMany({
        where:  { id: { in: productIds } },
        select: { id: true, openingRate: true },
    });
    const map = new Map<number, number>();
    for (const m of masters) {
        if (m.openingRate != null) {
            const n = toNumber(m.openingRate);
            if (n > 0) map.set(m.id, n);
        }
    }
    return map;
}

// ── Per-method math ─────────────────────────────────────────────────────────

// Tally convention: NEGATIVE stock is valued NEGATIVELY, not clamped to zero.
// Goods sold before their purchase is entered (stock arrives in January, the
// bill lands in February) leave a negative balance. Valuing that at ₹0 would
// silently overstate gross profit for the whole window between the sale and
// the late purchase entry — `COGS = Opening + Purchases − Closing` only holds
// if a negative closing carries its real negative value.
const valueOf = (qty: number, unitCost: number) => qty * unitCost;

function lastInward(p: ProductMaster, lots: Lot[]): ProductValuation {
    const qty = p.stock ?? 0;
    const unitCost = lots[lots.length - 1].rate;
    return {
        productId: p.id,
        qty,
        unitCost,
        value: valueOf(qty, unitCost),
        method: "LAST_INWARD",
    };
}

// FIFO: oldest receipts consumed first by sales. Remaining on-hand qty is
// priced at the most-recent surviving lots. We walk lots in REVERSE
// chronological order, filling qty from the most recent lots backward.
// This produces the same surviving-lot composition as a full FIFO replay
// against perfectly matched inward/outward totals.
function fifo(p: ProductMaster, lots: Lot[]): ProductValuation {
    const qty = p.stock ?? 0;
    if (qty <= 0) {
        // Nothing on hand to walk. Out of stock → the cost is what the next
        // piece costs, i.e. the most recent inward rate (owner 2026-12-12: a
        // sold-out product must still have a cost for pricing). Oversold → the
        // shortfall is carried at that rate too.
        const unitCost = lots[lots.length - 1].rate;
        return { productId: p.id, qty, unitCost, value: valueOf(qty, unitCost), method: "FIFO" };
    }
    let remaining = qty;
    let accValue = 0;
    for (let i = lots.length - 1; i >= 0 && remaining > 0; i -= 1) {
        const lot = lots[i];
        const take = Math.min(remaining, lot.qty);
        accValue  += take * lot.rate;
        remaining -= take;
    }
    if (remaining > 0) {
        // On-hand exceeds total inward (return/adjustment) — value the rest at
        // the oldest known rate so we don't under-count.
        accValue += remaining * lots[0].rate;
    }
    const unitCost = qty > 0 ? accValue / qty : 0;
    return { productId: p.id, qty, unitCost, value: accValue, method: "FIFO" };
}

/**
 * Unit figure for ONE product from a lot list, by method — the same math
 * valueStockBatch uses, exposed so another per-lot figure (pricing's shipping
 * per unit) is averaged exactly the way the purchase rate is. The `rate` of
 * each lot is whatever figure is being averaged; the unit of the answer is the
 * unit of `rate`. Empty lots → 0.
 */
export function unitCostFromLots(method: ValuationMethod, stock: number | null, lots: InwardLot[]): number {
    if (lots.length === 0) return 0;
    const p: ProductMaster = { id: 0, stock };
    switch (method) {
        case "LAST_INWARD":  return lastInward(p, lots).unitCost;
        case "FIFO":         return fifo(p, lots).unitCost;
    }
}

// ── Batch entry point ─────────────────────────────────────────────────────────

export async function valueStockBatch(
    products: ProductMaster[],
    method: ValuationMethod,
    asOf?: Date,
    db: typeof prisma = prisma,
): Promise<Map<number, ProductValuation>> {
    const out = new Map<number, ProductValuation>();
    if (products.length === 0) return out;

    const lotsByProduct = await loadInwardLots(products.map((p) => p.id), asOf, db);

    // Products with no lots at all need the opening-rate fallback.
    const needsOpeningFallback: ProductMaster[] = [];

    for (const p of products) {
        const lots = lotsByProduct.get(p.id) ?? [];

        // No history at all → fall through to opening-rate, then no-cost-basis.
        if (lots.length === 0) {
            needsOpeningFallback.push(p);
            continue;
        }

        out.set(p.id, method === "FIFO" ? fifo(p, lots) : lastInward(p, lots));
    }

    if (needsOpeningFallback.length > 0) {
        const openingRates = await loadOpeningRates(needsOpeningFallback.map((p) => p.id), db);
        for (const p of needsOpeningFallback) {
            const qty = p.stock ?? 0;
            const openingRate = openingRates.get(p.id);
            if (openingRate != null) {
                out.set(p.id, {
                    productId: p.id,
                    qty,
                    unitCost: openingRate,
                    value: valueOf(qty, openingRate),
                    method,
                    fallback: "no-receipt-history",
                });
            } else {
                out.set(p.id, {
                    productId: p.id,
                    qty,
                    unitCost: 0,
                    value: 0,
                    method,
                    fallback: "no-cost-basis",
                });
            }
        }
    }
    return out;
}

// ── Last-inward cost helper (PR 4) ───────────────────────────────────────────
// Convenience wrapper used by API routes that surface a `lastPurchasePaise`
// field — combobox, product transactions, master GET. Same code path as
// `valueStockBatch(., "LAST_INWARD")`; returns paise (Int) instead of rupees,
// and skips the per-product `{ unitCost, value, ... }` envelope.

export async function loadLastInwardCostMap(
    products: ProductMaster[],
): Promise<Map<number, number | null>> {
    const out = new Map<number, number | null>();
    if (products.length === 0) return out;
    const valuations = await valueStockBatch(products, "LAST_INWARD");
    for (const p of products) {
        const v = valuations.get(p.id);
        out.set(p.id, v && v.unitCost > 0 ? Math.round(v.unitCost * 100) : null);
    }
    return out;
}

// ── Org-wide total ────────────────────────────────────────────────────────────
// Drop-in for the BS closing-stock calculation. Method is selected by the BS
// dropdown (defaults to OrgDefaults.valuationMethod).
//
// Both totals below take the QUANTITY from the truth — `openingStock` master +
// the ledger — never from the saved `InvProduct.stock`. They used to: the live
// one valued `p.stock` itself, and both picked products with `stock not null`,
// so a product whose saved total was empty (a Vyapar opening never saved into
// it) dropped out of the books entirely — opening 10 @ ₹5 showed ₹0.
//
// Every product is in scope. One that was never tracked has quantity 0, and a
// zero quantity is worth nothing, so it adds nothing and is not counted.

export async function valueStockOrgTotal(method: ValuationMethod): Promise<{
    computed:     number;
    productCount: number;
    method:       ValuationMethod;
}> {
    // "Now" is the live rule (liveStock.ts): opening + EVERY ledger row, the same
    // figure the saved total is rebuilt to — including rows dated ahead of today.
    const masters = await prisma.invProduct.findMany({
        select: { id: true, openingStock: true, openingBranchId: true },
    });
    const live = await loadLiveStockMap(masters);
    return sumOrgValue(masters.map((m) => ({ id: m.id, stock: live.get(m.id) ?? 0 })), method);
}

// ── As-at-a-date org total (time-travel) ──────────────────────────────────────
//
// Reports for a closed period (P&L Opening/Closing Stock, a back-dated Balance
// Sheet) need "what was stock worth ON that date" — both halves dated:
//
//   qty  as-at = openingStock master + Σ(inQty − outQty) for rows dated ≤ asOf
//   cost as-at = the lot walk, capped at asOf (see loadInwardLots)
//
// Deliberately a READ-TIME replay: no snapshot table, no per-voucher stamping,
// nothing added to the posting path — so seeding purchases/sales is unaffected.
// It rides the existing @@index([productId, date]) on InvStockLedger.
export async function valueStockOrgTotalAsOf(
    asOf: Date,
    method: ValuationMethod,
): Promise<{
    computed:     number;
    productCount: number;
    method:       ValuationMethod;
}> {
    const [masters, moves] = await Promise.all([
        prisma.invProduct.findMany({ select: { id: true, openingStock: true } }),
        prisma.invStockLedger.groupBy({
            by:    ["productId"],
            where: {
                date: { lte: asOf },
                universalVoucher: { status: "POSTED" },
            },
            _sum:  { inQty: true, outQty: true },
        }),
    ]);

    const movementByProduct = new Map<number, number>();
    for (const m of moves) {
        movementByProduct.set(m.productId, toNumber(m._sum.inQty ?? 0) - toNumber(m._sum.outQty ?? 0));
    }

    // Same formula recomputeProductStock uses for "now", just date-capped:
    // openingStock is a master column, NOT a ledger row, so it is folded in
    // separately (exactly as GL folds Account.openingBalance into its closing).
    return sumOrgValue(masters.map((m) => ({
        id:    m.id,
        stock: toNumber(m.openingStock ?? 0) + (movementByProduct.get(m.id) ?? 0),
    })), method, asOf);
}

/** Value every product with stock on hand and add them up. Zero quantity is
 *  skipped before the lot walk — it is worth nothing whatever its cost. */
async function sumOrgValue(
    products: ProductMaster[],
    method: ValuationMethod,
    asOf?: Date,
): Promise<{ computed: number; productCount: number; method: ValuationMethod }> {
    const values = await valueStockBatch(products.filter((p) => (p.stock ?? 0) !== 0), method, asOf);
    let total = 0;
    let count = 0;
    for (const v of values.values()) {
        if (v.value === 0) continue;
        total += v.value;
        count += 1;
    }
    return { computed: total, productCount: count, method };
}
