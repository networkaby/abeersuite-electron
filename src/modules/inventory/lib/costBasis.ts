// Derived unit cost per product — the single cost basis for every report that
// needs "what did these goods cost us".
//
// COGS is NOT stored at sale time (VoucherInventoryLine has no costAtSale
// column, and outward InvStockLedger rows carry the SELLING rate). Unit cost is
// therefore reconstructed at report time from the stock ledger:
//
//   LAST_INWARD → the latest cost lot dated ≤ the period end.
//   FIFO        → a real first-in-first-out REPLAY: every stock-in and stock-out
//                 of the product, oldest first; each piece that leaves takes the
//                 cost of the oldest piece still on hand. The unit cost of a
//                 period = what the pieces SOLD in that period cost ÷ how many.
//                 (Before 2026-12-12 FIFO quietly fell back to weighted average
//                 here; WA / SA / MA are retired.)
//
// Lives in the inventory module (next to valuation.ts) because BI margin
// reports and the agent price API import it — one implementation.

import { prisma } from "@/shared/lib/prisma/prismaClient";
import { toNumber } from "@/modules/accountancy/lib/balance";
import { loadInwardLots } from "@/modules/inventory/lib/valuation";
import { fifoSoldCost, openingFallback, type FifoRow, type FifoSoldCost, type UnitCost } from "@/modules/inventory/lib/fifoReplay";

export type CostMethod = "FIFO" | "LAST_INWARD";

export type { CostFallback, UnitCost, FifoSoldCost } from "@/modules/inventory/lib/fifoReplay";

/** Org valuation method → the COGS method this cost basis supports. */
export function resolveCostMethod(method: string | null | undefined): CostMethod {
    return method === "LAST_INWARD" ? "LAST_INWARD" : "FIFO";
}

/**
 * Per-product LAST-INWARD unit cost from cost lots dated ≤ `asOf` + the opening
 * lot (loadInwardLots — sale returns are not cost lots). Cost basis is org-wide
 * on purpose: purchases may land at any branch, but the goods are the same goods.
 * Fallback: no lots → openingRate → 0 (flagged no-cost-basis).
 */
export async function loadUnitCostMap(productIds: number[], asOf: Date): Promise<Map<number, UnitCost>> {
    const out = new Map<number, UnitCost>();
    if (productIds.length === 0) return out;
    const [lotsByProduct, openingRates] = await Promise.all([
        loadInwardLots(productIds, asOf),
        loadOpeningRateMap(productIds),
    ]);
    for (const id of productIds) {
        const lots = lotsByProduct.get(id);
        out.set(id, lots && lots.length > 0 ? { unitCost: lots[lots.length - 1].rate } : openingFallback(openingRates.get(id)));
    }
    return out;
}

/** Ship paise per unit for one lot: product → (shipLotKey → paise). Optional. */
export type ShipByLot = Map<number, Map<string, number>>;

/**
 * Real FIFO cost of the pieces SOLD (customer sale types) between `from` and
 * `to`, per product, in ₹ per unit — base rate and shipping, both from the same
 * consumed lots.
 *
 * The replay, per product, oldest row first (date, then id):
 *   • opening lot (master openingStock @ openingRate) joins the queue first;
 *   • a cost inward (purchase, GRN, physical stock, manufacturing) joins the back;
 *   • a SALE_RETURN goes back on the FRONT at the cost those pieces left at —
 *     never at its own (selling) rate;
 *   • any outward (sale, POS, purchase return, manufacturing) takes from the
 *     front. Selling more than is on hand runs a deficit: the missing pieces are
 *     costed at the next purchase that arrives (the goods sold before their bill
 *     was entered), or, if none comes by `to`, the last known rate.
 * Only customer-sale outward inside [from, to] is summed into the answer.
 * A product with no such sale gets the FIFO cost of its stock on hand at `to`
 * (what the pieces it still holds cost), so a return-only period still has a cost.
 */
export async function loadFifoSoldCostMap(
    productIds: number[],
    from: Date,
    to: Date,
    shipByLot?: ShipByLot,
): Promise<Map<number, FifoSoldCost>> {
    const out = new Map<number, FifoSoldCost>();
    if (productIds.length === 0) return out;

    const [rows, masters] = await Promise.all([
        prisma.invStockLedger.findMany({
            where: {
                productId: { in: productIds },
                date: { lte: to },
                universalVoucher: { status: "POSTED" },
                OR: [{ inQty: { gt: 0 } }, { outQty: { gt: 0 } }],
            },
            select: {
                productId: true, universalVoucherId: true, date: true,
                inQty: true, outQty: true, rate: true,
                universalVoucher: { select: { type: true } },
            },
            orderBy: [{ date: "asc" }, { id: "asc" }],
        }),
        prisma.invProduct.findMany({
            where: { id: { in: productIds } },
            select: { id: true, openingStock: true, openingRate: true, openingStockDate: true },
        }),
    ]);

    const rowsByProduct = new Map<number, FifoRow[]>();
    for (const r of rows) {
        const row: FifoRow = {
            date: r.date, voucherId: r.universalVoucherId, type: r.universalVoucher.type,
            inQty: toNumber(r.inQty), outQty: toNumber(r.outQty), rate: toNumber(r.rate),
        };
        const arr = rowsByProduct.get(r.productId);
        if (arr) arr.push(row); else rowsByProduct.set(r.productId, [row]);
    }
    const masterById = new Map(masters.map((m) => [m.id, m]));

    for (const id of productIds) {
        const m = masterById.get(id);
        const inRange = !m?.openingStockDate || m.openingStockDate <= to;
        const opening = inRange
            ? { qty: m?.openingStock != null ? toNumber(m.openingStock) : 0, rate: m?.openingRate != null ? toNumber(m.openingRate) : 0 }
            : { qty: 0, rate: 0 };
        out.set(id, fifoSoldCost(rowsByProduct.get(id) ?? [], opening, from, shipByLot?.get(id)));
    }
    return out;
}

async function loadOpeningRateMap(productIds: number[]): Promise<Map<number, number>> {
    const masters = await prisma.invProduct.findMany({
        where: { id: { in: productIds } },
        select: { id: true, openingRate: true },
    });
    const out = new Map<number, number>();
    for (const m of masters) {
        const r = m.openingRate != null ? toNumber(m.openingRate) : 0;
        if (r > 0) out.set(m.id, r);
    }
    return out;
}
