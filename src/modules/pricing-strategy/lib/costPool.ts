// Additional-cost (shipping/courier) pool — the read side of the pricing-strategy
// decision-support layer.
//
// HARD RULE: this module is READ-ONLY relative to the GL. It only reads POSTED
// `JournalLine` debits under the nominated pool AccountGroup and the
// `CostPoolDraw` rows that consume them. It NEVER writes a journal entry / line.
//
// A "pool entry" = one POSTED debit to a ledger in OrgDefaults.shippingPoolGroup.
// Each entry is consumed by CostPoolDraw rows:
//   ALLOCATION → a per-unit surcharge attributed to a product (pricing).
//   DISMISSAL  → written off as office expense (leaves the waiting list).
// Per entry: remaining = lineAmount − Σ(draws.amountPaise). Waiting = remaining > 0.
//
// DERIVE RULE for a product's additional cost per unit: each purchase carries
// only the shipping allocated to it (₹0 when none), and the product's own cost
// method averages it over the same lots as the purchase rate — see
// `getAdditionalCostByMethod`. Change the rule there only.

import { prisma } from "@/shared/lib/prisma/prismaClient";
import { subtreeIds } from "@/shared/lib/tree";
import { toNumber } from "@/modules/accountancy/lib/balance";
import {
    loadInwardLots,
    unitCostFromLots,
    type InwardLot,
    type ValuationMethod,
} from "@/modules/inventory/lib/valuation";

/** Decimal rupees → integer paise. Matches resolveCost.ts's boundary convention. */
function rupeesToPaise(d: unknown): number {
    return Math.round(toNumber(d as never) * 100);
}

export interface PoolEntry {
    /** The spine VoucherGlLine this pool entry is — the draw's `sourceGlLineId`. */
    glLineId: number;
    /** ISO date of the posted entry. */
    date: string;
    ledgerId: number;
    ledgerName: string;
    /** The originating VOUCHER number (Payment / Purchase / Journal …) — NOT the
     *  internal GL JournalEntry reference, which is never surfaced to users. */
    reference: string;
    referenceType: string | null;
    amountPaise: number;
    allocatedPaise: number;
    dismissedPaise: number;
    remainingPaise: number;
}

export interface PoolSummary {
    configured: boolean;
    groupId: number | null;
    groupName: string | null;
    /** Leaf ledgers under the pool group (display / info). */
    ledgers: { id: number; name: string }[];
    /** Entries with remaining > 0 — the waiting list. */
    entries: PoolEntry[];
    poolTotalPaise: number;
    allocatedTotalPaise: number;
    dismissedTotalPaise: number;
    waitingTotalPaise: number;
}

/** The nominated pool group id, or null when the feature is unconfigured. */
export async function getShippingPoolGroupId(): Promise<number | null> {
    const od = await prisma.orgDefaults.findUnique({
        where: { id: 1 },
        select: { shippingPoolGroupId: true },
    });
    return od?.shippingPoolGroupId ?? null;
}

/** Accounts (ledgers) under a group + all its descendant groups. */
async function getPoolLedgers(groupId: number): Promise<{ id: number; name: string }[]> {
    const allGroups = await prisma.accountGroup.findMany({ select: { id: true, parentId: true } });
    const groupIds = subtreeIds(allGroups, groupId);
    return prisma.account.findMany({
        where: { groupId: { in: groupIds } },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
    });
}

/**
 * Full pool snapshot: waiting entries (remaining > 0) + summary totals.
 * `asOf` optionally caps which posted debits are considered (defaults to all).
 *
 * Reads the universal-voucher spine (`VoucherGlLine`) — each POSTED DEBIT to a
 * pool ledger is one pool entry. The originating document number / type come
 * straight off the spine header (`voucherNo` / `type`); the internal GL
 * reference is never surfaced.
 */
export async function getPoolSummary(asOf?: Date): Promise<PoolSummary> {
    const groupId = await getShippingPoolGroupId();
    if (groupId == null) {
        return {
            configured: false, groupId: null, groupName: null, ledgers: [],
            entries: [], poolTotalPaise: 0, allocatedTotalPaise: 0,
            dismissedTotalPaise: 0, waitingTotalPaise: 0,
        };
    }

    const [group, ledgers] = await Promise.all([
        prisma.accountGroup.findUnique({ where: { id: groupId }, select: { name: true } }),
        getPoolLedgers(groupId),
    ]);
    const ledgerIds = ledgers.map((l) => l.id);
    // Ledger names — VoucherGlLine is a scalar/id-only spine record (no `account`
    // relation; that lands in G4), so resolve the display name from the masters.
    const ledgerNameById = new Map(ledgers.map((l) => [l.id, l.name]));

    // Every POSTED debit to a pool ledger = one pool entry (read from the spine).
    const lines = ledgerIds.length === 0 ? [] : await prisma.voucherGlLine.findMany({
        where: {
            type: "DEBIT",
            accountId: { in: ledgerIds },
            universalVoucher: { status: "POSTED", ...(asOf ? { date: { lte: asOf } } : {}) },
        },
        select: {
            id: true,
            amount: true,
            accountId: true,
            universalVoucher: { select: { date: true, voucherNo: true, type: true } },
        },
        orderBy: { id: "desc" },
    });

    // Sum draws per source line + kind.
    const lineIds = lines.map((l) => l.id);
    const drawSums = lineIds.length === 0 ? [] : await prisma.additionalCostAllocation.groupBy({
        by: ["sourceVoucherGlLineId", "kind"],
        _sum: { amountPaise: true },
        where: { sourceVoucherGlLineId: { in: lineIds } },
    });
    const allocByLine = new Map<number, number>();
    const dismissByLine = new Map<number, number>();
    for (const d of drawSums) {
        if (d.sourceVoucherGlLineId == null) continue;
        const sum = d._sum.amountPaise ?? 0;
        if (d.kind === "ALLOCATION") allocByLine.set(d.sourceVoucherGlLineId, sum);
        else dismissByLine.set(d.sourceVoucherGlLineId, sum);
    }

    let poolTotalPaise = 0, allocatedTotalPaise = 0, dismissedTotalPaise = 0, waitingTotalPaise = 0;
    const entries: PoolEntry[] = [];
    for (const l of lines) {
        const amountPaise = rupeesToPaise(l.amount);
        const allocatedPaise = allocByLine.get(l.id) ?? 0;
        const dismissedPaise = dismissByLine.get(l.id) ?? 0;
        const remainingPaise = amountPaise - allocatedPaise - dismissedPaise;
        poolTotalPaise += amountPaise;
        allocatedTotalPaise += allocatedPaise;
        dismissedTotalPaise += dismissedPaise;
        if (remainingPaise > 0) {
            waitingTotalPaise += remainingPaise;
            entries.push({
                glLineId: l.id,
                date: l.universalVoucher.date.toISOString(),
                ledgerId: l.accountId,
                ledgerName: ledgerNameById.get(l.accountId) ?? "—",
                reference: l.universalVoucher.voucherNo ?? "—",
                referenceType: l.universalVoucher.type ?? null,
                amountPaise, allocatedPaise, dismissedPaise, remainingPaise,
            });
        }
    }

    return {
        configured: true,
        groupId,
        groupName: group?.name ?? null,
        ledgers,
        entries,
        poolTotalPaise,
        allocatedTotalPaise,
        dismissedTotalPaise,
        waitingTotalPaise,
    };
}

/** Remaining (un-drawn) paise on one posted debit (a spine VoucherGlLine). Used
 *  to validate a new draw. */
export async function getEntryRemainingPaise(glLineId: number): Promise<number | null> {
    const line = await prisma.voucherGlLine.findFirst({
        where: {
            id: glLineId,
            type: "DEBIT",
            universalVoucher: { status: "POSTED" },
        },
        select: { amount: true },
    });
    if (!line) return null; // not a live pool-eligible debit
    const draws = await prisma.additionalCostAllocation.aggregate({
        _sum: { amountPaise: true },
        where: { sourceVoucherGlLineId: glLineId },
    });
    return rupeesToPaise(line.amount) - (draws._sum.amountPaise ?? 0);
}

/**
 * Per-product additional cost (shipping / courier per unit, GST-EXCLUSIVE paise)
 * worked out by the product's OWN cost method, purchase by purchase.
 *
 * Each inward lot carries only the shipping allocated to THAT purchase on the
 * Costing page (all legs of one shipment add up — bill freight, a separate
 * courier payment, a local carrier). A purchase with nothing allocated carries
 * ₹0 (free shipping, or not allocated yet). Then the same method that turns
 * the lots' purchase rates into the cost turns the lots' shipping into the
 * shipping per unit — so rate and shipping always come from the same purchases:
 *   LAST_INWARD → the last purchase's own shipping (₹0 if it had none)
 *   FIFO        → averaged over the same lots the stock on hand comes from
 *                 (stock at 0 or below → the last purchase's).
 *
 * Owner 2026-12-12: the old rule ("latest purchase that HAS an allocation")
 * put the 24 Nov ₹5 courier on paper bought 28 Nov with free shipping.
 * Allocations with no source voucher (ad-hoc rows) attach to the product's
 * latest lot on or before their date. Products with no allocation at all are
 * absent from the map (treat as 0 at the call site).
 */
export async function getAdditionalCostByMethod(
    products: { id: number; stock: number | null; method: ValuationMethod }[],
    /** Only lots and allocations dated ≤ asOf (BI reports for a past period). Omit = now. */
    asOf?: Date,
    db: typeof prisma = prisma,
): Promise<Map<number, number>> {
    const out = new Map<number, number>();
    if (products.length === 0) return out;
    const { lotsByProduct, shipByProduct } = await loadShipByLot(products.map((p) => p.id), asOf, db);

    for (const p of products) {
        const ship = shipByProduct.get(p.id);
        const lots = lotsByProduct.get(p.id);
        if (!ship || !lots || lots.length === 0) continue;
        // Same lots, but `rate` = this lot's shipping per unit.
        const shipLots = lots.map((l) => ({ ...l, rate: ship.get(shipLotKey(l)) ?? 0 }));
        out.set(p.id, Math.round(unitCostFromLots(p.method, p.stock, shipLots)));
    }
    return out;
}

/** Key that ties a lot to its shipping: the purchase voucher, or the lot itself
 *  for the synthetic opening lot. One purchase can hold the product on two
 *  lines — both lines carry the same per-unit. */
export const shipLotKey = (l: { voucherId: number | null; id: number }): string =>
    l.voucherId != null ? `v${l.voucherId}` : `l${l.id}`;

/**
 * Shipping paise per unit for every inward lot of these products — the Costing
 * page's allocations tied to the purchase they belong to. Allocations with no
 * source voucher (ad-hoc rows) attach to the product's latest lot on or before
 * their date. Products with no allocation are absent from `shipByProduct`.
 * Shared by pricing (getAdditionalCostByMethod) and the BI FIFO replay, so both
 * read the same shipping for the same purchase.
 */
export async function loadShipByLot(
    productIds: number[],
    asOf?: Date,
    db: typeof prisma = prisma,
): Promise<{ lotsByProduct: Map<number, InwardLot[]>; shipByProduct: Map<number, Map<string, number>> }> {
    const shipByProduct = new Map<number, Map<string, number>>();
    if (productIds.length === 0) return { lotsByProduct: new Map(), shipByProduct };
    const allocs = await db.additionalCostAllocation.findMany({
        where: {
            kind: "ALLOCATION",
            productId: { in: productIds },
            perUnitPaise: { not: null },
            ...(asOf ? { date: { lte: asOf } } : {}),
        },
        select: { productId: true, perUnitPaise: true, sourceUniversalVoucherId: true, date: true },
    });
    if (allocs.length === 0) return { lotsByProduct: new Map(), shipByProduct };

    const withAlloc = new Set(allocs.map((a) => a.productId));
    const lotsByProduct = await loadInwardLots(productIds.filter((id) => withAlloc.has(id)), asOf, db);
    for (const a of allocs) {
        if (a.productId == null) continue;
        const lots = lotsByProduct.get(a.productId) ?? [];
        let key: string | null = a.sourceUniversalVoucherId != null ? `v${a.sourceUniversalVoucherId}` : null;
        if (key == null) {
            const onOrBefore = lots.filter((l) => l.date <= a.date);
            const lot = onOrBefore[onOrBefore.length - 1] ?? lots[0];
            if (!lot) continue;
            key = shipLotKey(lot);
        }
        const m = shipByProduct.get(a.productId) ?? new Map<string, number>();
        m.set(key, (m.get(key) ?? 0) + (a.perUnitPaise ?? 0));
        shipByProduct.set(a.productId, m);
    }
    return { lotsByProduct, shipByProduct };
}
