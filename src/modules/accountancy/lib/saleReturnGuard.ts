// A sale and its returns must not both undo the same goods: the return brings the item
// back, and a cancel (or delete) of the sale would bring it back again. Call these inside
// the save, after the voucher's own row is locked.

import type { Prisma } from "@/generated/prisma/client";
import { LifecycleError, lockVoucher } from "@/modules/accountancy/lib/voucherLifecycle";
import { overReturnedProduct, sumByProduct, type QtyLine } from "@/modules/accountancy/lib/returnQty";
import { readSettlement } from "@/shared/lib/accountancy/settlement";
import { BUNDLE_CLAWBACK_CHARGE_KIND } from "@/modules/inventory/lib/bundles";

const SALE_TYPES = ["SALE", "POS", "ONLINE_INVOICE"];

export function lineReturnKey(productId: number, kitGroupId?: string | null): string {
    return `${productId}::${kitGroupId ?? ""}`;
}

export interface PriorReturnSummary {
    byKey: Map<string, number>;
    byProduct: Map<number, number>;
    priorClawBackByKit: Record<string, number>;
}

/**
 * Summarize already-returned quantities (keyed both per `(productId, kitGroupId)`
 * and per `productId` for legacy returns without `kitGroupId`) plus prior cumulative
 * bundle claw-backs deducted per `kitGroupId`.
 */
export async function returnedSummaryForSale(
    db: Pick<Prisma.TransactionClient, "voucherDetail" | "voucherInventoryLine">,
    originalId: number,
    options?: { excludeReturnVoucherId?: number },
): Promise<PriorReturnSummary> {
    const returns = await db.voucherDetail.findMany({
        where: {
            refVoucherId: originalId,
            ...(options?.excludeReturnVoucherId != null ? { id: { not: options.excludeReturnVoucherId } } : {}),
            universalVoucher: { type: "SALE_RETURN", status: "POSTED" },
        },
        select: { universalVoucherId: true, settlementJson: true },
    });
    const uvIds = returns.map((r) => r.universalVoucherId).filter((id): id is number => id != null);
    const lines =
        uvIds.length === 0
            ? []
            : await db.voucherInventoryLine.findMany({
                  where: { universalVoucherId: { in: uvIds } },
                  select: { productId: true, kitGroupId: true, quantity: true },
              });

    const byKey = new Map<string, number>();
    const byProduct = new Map<number, number>();
    for (const l of lines) {
        const qty = Number(l.quantity) || 0;
        const k = lineReturnKey(l.productId, l.kitGroupId);
        byKey.set(k, (byKey.get(k) ?? 0) + qty);
        byProduct.set(l.productId, (byProduct.get(l.productId) ?? 0) + qty);
    }

    const priorClawBackByKit: Record<string, number> = {};
    for (const r of returns) {
        const s = readSettlement(r.settlementJson);
        for (const ch of s.charges) {
            if (ch.chargeKind === BUNDLE_CLAWBACK_CHARGE_KIND && ch.kitGroupId) {
                // On SALE_RETURN charges: negative amount = deduction from refund (claw-back),
                // positive amount = restoration to customer. Net claw-back deducted = -(amount + taxAmount).
                const deltaIncl = -(Number(ch.amount) + Number(ch.taxAmount ?? 0));
                priorClawBackByKit[ch.kitGroupId] =
                    Math.round(((priorClawBackByKit[ch.kitGroupId] ?? 0) + deltaIncl) * 100) / 100;
            }
        }
    }

    return { byKey, byProduct, priorClawBackByKit };
}

/**
 * Quantity already returned against one sale line. Matched on `(productId, kitGroupId)`;
 * a legacy return with no set tag counts only when the sale has no sets and the item
 * sits on one line — otherwise it cannot be told which line it belonged to.
 */
export function returnedForSaleLine(
    summary: PriorReturnSummary,
    line: { productId: number; kitGroupId?: string | null },
    saleLines: ReadonlyArray<{ productId: number; kitGroupId?: string | null }>,
): number {
    const k = lineReturnKey(line.productId, line.kitGroupId);
    if (summary.byKey.has(k)) return summary.byKey.get(k) ?? 0;
    const onlyLine = saleLines.filter((l) => l.productId === line.productId).length === 1;
    if (onlyLine && !saleLines.some((l) => l.kitGroupId != null)) return summary.byProduct.get(line.productId) ?? 0;
    return 0;
}

/** Quantity already returned against a sale, per product. */
export async function returnedQtyByProduct(db: Prisma.TransactionClient, originalId: number): Promise<Map<number, number>> {
    const returns = await db.voucherDetail.findMany({
        where:  { refVoucherId: originalId, universalVoucher: { status: "POSTED" } },
        select: { universalVoucherId: true },
    });
    const uvIds = returns.map((r) => r.universalVoucherId).filter((id): id is number => id != null);
    const lines = uvIds.length === 0 ? [] : await db.voucherInventoryLine.findMany({
        where:  { universalVoucherId: { in: uvIds } },
        select: { productId: true, quantity: true },
    });
    return sumByProduct(lines);
}

/** Refuse to cancel / delete a sale while a return of it is posted. */
export async function ensureNoPostedReturn(tx: Prisma.TransactionClient, saleDetailId: number, verb: "cancel" | "delete"): Promise<void> {
    const returns = await tx.voucherDetail.findMany({
        where:  { refVoucherId: saleDetailId, universalVoucher: { type: "SALE_RETURN", status: "POSTED" } },
        select: { id: true, universalVoucher: { select: { voucherNo: true } } },
    });
    if (returns.length === 0) return;
    const names = returns.map((r) => r.universalVoucher?.voucherNo ?? `#${r.id}`).join(", ");
    throw new LifecycleError(409, `This sale has a return (${names}). Cancel the return first, then ${verb} the sale.`);
}

/**
 * Refuse to put a return back on the books when its sale is not posted, or when it would
 * return more than was sold. A return with no sale behind it passes. Takes the sale's row.
 */
export async function ensureReturnFits(tx: Prisma.TransactionClient, saleDetailId: number | null, lines: QtyLine[]): Promise<void> {
    if (saleDetailId == null) return;
    const sale = await tx.voucherDetail.findUnique({
        where:  { id: saleDetailId },
        select: { universalVoucherId: true, universalVoucher: { select: { type: true, voucherNo: true } } },
    });
    if (sale?.universalVoucherId == null || !SALE_TYPES.includes(sale.universalVoucher?.type ?? "")) return;
    const saleNo = sale.universalVoucher?.voucherNo ?? `#${saleDetailId}`;
    const now = await lockVoucher(tx, sale.universalVoucherId);
    if (now?.status !== "POSTED") {
        throw new LifecycleError(409, `Its sale ${saleNo} is not posted. Restore the sale first.`);
    }
    const sold = await tx.voucherInventoryLine.findMany({
        where:  { universalVoucherId: sale.universalVoucherId },
        select: { productId: true, quantity: true },
    });
    if (overReturnedProduct(sold, await returnedQtyByProduct(tx, saleDetailId), lines) != null) {
        throw new LifecycleError(409, `Sale ${saleNo} would be returned more than it was sold — another return already covers it.`);
    }
}

/**
 * The sale a return from the Recycle Bin belongs to, as it stands now. A sale that was
 * deleted and put back has a fresh id, so it is found by its number. Null = it had none.
 * Still in the bin → refused: without the link the same goods could be returned again.
 */
export async function saleForRestoredReturn(tx: Prisma.TransactionClient, refVoucherId: unknown): Promise<number | null> {
    if (typeof refVoucherId !== "number") return null;
    const live = await tx.voucherDetail.findUnique({ where: { id: refVoucherId }, select: { id: true } });
    if (live) return live.id;
    const copy = await tx.auditLog.findFirst({
        where:   { entityType: "INV_VOUCHER", originalId: refVoucherId, subtype: { in: SALE_TYPES } },
        orderBy: { id: "desc" },
        select:  { originalRef: true, subtype: true },
    });
    if (!copy?.originalRef || !copy.subtype) return null;
    const back = await tx.voucherDetail.findFirst({
        where:  { universalVoucher: { voucherNo: copy.originalRef, type: copy.subtype } },
        select: { id: true },
    });
    if (!back) throw new LifecycleError(409, `Its sale ${copy.originalRef} is in the Recycle Bin. Restore the sale first.`);
    return back.id;
}
