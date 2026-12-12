// Cost-basis resolver for the pricing-strategy module.
//
// Single source of truth: `InvStockLedger` rows (opening + every voucher
// inward), walked via `valueStockBatch`. The cached `InvProduct.costPaise`
// column was removed in PR 3 of noble-boole; every method now derives cost
// directly from the ledger and opening master fields.
//
// Methods: FIFO | LAST_INWARD. `STD_COST` was dropped (dead weight); `LIFO`
// (banned for Indian tax reporting); WEIGHTED_AVG / SIMPLE_AVG / MONTHLY_AVG
// retired 2026-12-12 (owner).
//
// Fallback chain — shared by every method:
//   method-empty → LAST_INWARD → openingRate → no-cost-basis (Needs Attention).

import { prisma } from "@/shared/lib/prisma/prismaClient";
import { valueStockBatch, DEFAULT_VALUATION_METHOD } from "@/modules/inventory/lib/valuation";
import type { CostMethod } from "@/generated/prisma/client";

export interface PricingProduct {
    id: number;
    stock: number | null;
}

export type CostFallback =
    | "no-receipt-history"
    | "no-cost-basis";

export interface ResolvedCost {
    productId: number;
    /** null when no usable cost data exists for the product. */
    costPaise: number | null;
    method: CostMethod;
    fallback?: CostFallback;
}

export async function resolveCostBatch(
    products: PricingProduct[],
    method: CostMethod,
    db: typeof prisma = prisma,
): Promise<Map<number, ResolvedCost>> {
    const out = new Map<number, ResolvedCost>();
    if (products.length === 0) return out;

    // The shared ledger walk; convert rupees → paise.
    const vals = await valueStockBatch(
        products.map((p) => ({ id: p.id, stock: p.stock })),
        method,
        undefined,
        db,
    );
    for (const p of products) {
        const v = vals.get(p.id);
        if (!v) continue;
        const paise = v.unitCost > 0 ? Math.round(v.unitCost * 100) : null;
        const entry: ResolvedCost = { productId: p.id, costPaise: paise, method };
        if (v.fallback === "no-receipt-history") entry.fallback = "no-receipt-history";
        else if (v.fallback === "no-cost-basis") entry.fallback = "no-cost-basis";
        out.set(p.id, entry);
    }
    return out;
}

/// One-call effective cost per product (paise, GST-EXCLUSIVE): resolves each
/// product's cost by its OWN effective method (product.costMethod ??
/// OrgDefaults.valuationMethod), batched per method. The single shared basis for
/// every "% of cost" consumer — pricing apply, POS lookup snapshot, and the POS
/// spend-tier discount — so they can never disagree. (%-type coupons no longer
/// use cost: they discount the sale value, so cost can't be derived from them.)
export async function resolveEffectiveCostMap(productIds: number[]): Promise<Map<number, number | null>> {
    const out = new Map<number, number | null>();
    const ids = [...new Set(productIds)];
    if (ids.length === 0) return out;
    const [orgDefaults, products] = await Promise.all([
        prisma.orgDefaults.findUnique({ where: { id: 1 }, select: { valuationMethod: true } }),
        prisma.invProduct.findMany({ where: { id: { in: ids } }, select: { id: true, stock: true, costMethod: true } }),
    ]);
    const orgMethod: CostMethod = orgDefaults?.valuationMethod ?? DEFAULT_VALUATION_METHOD;
    const byMethod = new Map<CostMethod, PricingProduct[]>();
    for (const p of products) {
        const m = p.costMethod ?? orgMethod;
        const bucket = byMethod.get(m) ?? [];
        bucket.push({ id: p.id, stock: p.stock });
        byMethod.set(m, bucket);
    }
    for (const [method, group] of byMethod.entries()) {
        const resolved = await resolveCostBatch(group, method);
        for (const [id, r] of resolved) out.set(id, r.costPaise);
    }
    return out;
}

export async function resolveCost(
    product: PricingProduct,
    method: CostMethod,
): Promise<ResolvedCost> {
    const m = await resolveCostBatch([product], method);
    return (
        m.get(product.id) ?? {
            productId: product.id,
            costPaise:  null,
            method,
            fallback:   "no-cost-basis",
        }
    );
}
