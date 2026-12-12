// The FIFO replay for ONE product — pure (no database), so it can be tested on
// its own. costBasis.loadFifoSoldCostMap loads the rows and calls it; the rules
// are written there.

import { CUSTOMER_SALE_VOUCHER_TYPES } from "@/shared/lib/constants/accounting";
import { NON_COST_INWARD_TYPES } from "@/shared/lib/constants/inventory";

export type CostFallback = "opening-rate" | "no-cost-basis";

export type UnitCost = { unitCost: number; fallback?: CostFallback };

export type FifoSoldCost = UnitCost & {
    /** Shipping ₹ per unit sold, averaged over the same consumed lots. */
    shipCost: number;
};

/** One stock-ledger row as the FIFO replay reads it (oldest first). */
export type FifoRow = { date: Date; voucherId: number; type: string; inQty: number; outQty: number; rate: number };

/**
 * The FIFO replay for ONE product — pure, see loadFifoSoldCostMap for the rules.
 * `rows` are sorted oldest first and end at the period end. `ship` maps a lot
 * key → paise per unit (`v<voucherId>`, `l-1` for the opening lot), as
 * costPool.shipLotKey builds it.
 */
export function fifoSoldCost(
    rows: FifoRow[],
    opening: { qty: number; rate: number },
    from: Date,
    ship?: Map<string, number>,
): FifoSoldCost {
    const saleTypes = new Set<string>(CUSTOMER_SALE_VOUCHER_TYPES);
    const nonCost = new Set<string>(NON_COST_INWARD_TYPES);
    type Piece = { qty: number; rate: number; ship: number };
    const queue: Piece[] = [];
    let lastRate: number | null = null;
    let lastShip = 0;
    // Pieces sold with nothing on hand; the next cost inward pays for them.
    let deficit = 0;
    let deficitInPeriod = 0;
    // What the most recent outward pieces cost — a sale return goes back at this.
    let lastOut: { rate: number; ship: number } | null = null;
    let soldQty = 0, soldValue = 0, soldShip = 0;

    if (opening.qty > 0 && opening.rate > 0) {
        queue.push({ qty: opening.qty, rate: opening.rate, ship: ship?.get("l-1") ?? 0 });
        lastRate = opening.rate;
    }

    for (const r of rows) {
        const inPeriod = r.date >= from && saleTypes.has(r.type);

        if (r.inQty > 0) {
            if (nonCost.has(r.type)) {
                // Came back at what it left at, on the front (it was the oldest out).
                const back = lastOut ?? { rate: lastRate ?? 0, ship: lastShip };
                queue.unshift({ qty: r.inQty, rate: back.rate, ship: back.ship });
            } else {
                const piece: Piece = { qty: r.inQty, rate: r.rate, ship: ship?.get(`v${r.voucherId}`) ?? 0 };
                lastRate = piece.rate;
                lastShip = piece.ship;
                // Fill the deficit first — those pieces were already sold.
                if (deficit > 0) {
                    const fill = Math.min(deficit, piece.qty);
                    const fillPeriod = Math.min(deficitInPeriod, fill);
                    soldValue += fillPeriod * piece.rate;
                    soldShip += fillPeriod * piece.ship;
                    deficitInPeriod -= fillPeriod;
                    deficit -= fill;
                    piece.qty -= fill;
                }
                if (piece.qty > 0) queue.push(piece);
            }
        }

        if (r.outQty > 0) {
            let need = r.outQty;
            let value = 0, shipValue = 0;
            while (need > 0 && queue.length > 0) {
                const head = queue[0];
                const take = Math.min(need, head.qty);
                value += take * head.rate;
                shipValue += take * head.ship;
                head.qty -= take;
                need -= take;
                lastOut = { rate: head.rate, ship: head.ship };
                if (head.qty <= 1e-9) queue.shift();
            }
            if (inPeriod) {
                soldQty += r.outQty;
                soldValue += value;
                soldShip += shipValue;
            }
            if (need > 0) {
                deficit += need;
                if (inPeriod) deficitInPeriod += need;
            }
        }
    }

    // Sold in the period, no purchase by the period end covered it → last known rate.
    if (deficitInPeriod > 0 && lastRate != null) {
        soldValue += deficitInPeriod * lastRate;
        soldShip += deficitInPeriod * lastShip;
        deficitInPeriod = 0;
    }
    if (soldQty > 0 && deficitInPeriod === 0) {
        return { unitCost: soldValue / soldQty, shipCost: soldShip / 100 / soldQty };
    }
    // No sale in the period: the FIFO cost of what is still on hand at the period end.
    const onHand = queue.reduce((s, p) => s + p.qty, 0);
    if (onHand > 0) {
        return {
            unitCost: queue.reduce((s, p) => s + p.qty * p.rate, 0) / onHand,
            shipCost: queue.reduce((s, p) => s + p.qty * p.ship, 0) / 100 / onHand,
        };
    }
    if (lastRate != null) return { unitCost: lastRate, shipCost: lastShip / 100 };
    return { ...openingFallback(opening.rate > 0 ? opening.rate : undefined), shipCost: 0 };
}

export function openingFallback(openRate: number | undefined): UnitCost {
    return openRate ? { unitCost: openRate, fallback: "opening-rate" } : { unitCost: 0, fallback: "no-cost-basis" };
}
