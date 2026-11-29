/**
 * Pure domain helpers for virtual Product Bundles (groups / kits).
 *
 * All money values are rounded to 2 decimal places (rupees). Shared across:
 *   - Pricing Strategy → Bundles master & preview
 *   - POS / Sale invoice explosion, live rule evaluation, and price floors
 *   - Shop storefront pricing, availability (`stock - reserved`), and orders
 *   - Sales Returns & POS Returns partial/full claw-back calculations
 *   - Print grouping (HEADING vs SET_ONLY)
 *
 * No Prisma or DOM imports — safe for server routes, client components, and tests.
 */

export type BundleDiscountType = "FIXED" | "PERCENT";
export type BundlePrintMode = "HEADING" | "SET_ONLY";

export interface ProductBundleLineMeta {
    productId: number;
    qty: number;
    isMandatory: boolean;
    minQty: number;
    sortOrder: number;
}

export interface ProductBundleMeta {
    id: number;
    discountType: BundleDiscountType;
    discountValue: number;
    minKeepPercent: number;
    isActive: boolean;
    lines: ProductBundleLineMeta[];
}

export class BundleGuardError extends Error {
    statusCode: number;
    constructor(message: string, statusCode = 400) {
        super(message);
        this.name = "BundleGuardError";
        this.statusCode = statusCode;
    }
}

export interface BundleStockSource {
    stock?: number | null;
    reserved?: number | null;
}

export interface BundleLineSpec {
    productId: number;
    name?: string;
    sku?: string | null;
    unit?: string;
    /** Component quantity included in 1 bundle set. */
    qty: number;
    isMandatory: boolean;
    /** Minimum quantity required per 1 bundle set when mandatory. */
    minQty: number;
    sortOrder?: number;
    /** GST-inclusive unit selling price (InvProduct.salePrice, rupees). */
    unitPriceIncl: number;
    /** Optional GST rate % (0, 5, 12, 18, 28). Defaults to 0. */
    taxRate?: number;
    stock?: number | null;
    reserved?: number | null;
    weightKg?: number | null;
    lengthCm?: number | null;
    breadthCm?: number | null;
    heightCm?: number | null;
}

export interface BundleDefinitionDTO {
    id: number;
    productId: number;
    productName: string;
    productSku?: string | null;
    discountType: BundleDiscountType;
    discountValue: number;
    minKeepPercent: number;
    isActive: boolean;
    notes?: string;
    lines: BundleLineSpec[];
}

export interface BundlePricingSummary {
    componentSumIncl: number;
    discountIncl: number;
    bundlePriceIncl: number;
    effectivePercent: number;
    availableSets: number;
    inStock: boolean;
    limitingProductId: number | null;
    totalWeightKg: number;
}

/** Frozen snapshot per kitGroupId saved on VoucherDetail.bundleSnapshotJson */
export interface VoucherBundleSnapshotLine {
    productId: number;
    name?: string;
    /** Target quantity for the whole exploded kitGroupId (`line.qty * setCount`). */
    fullQty: number;
    isMandatory: boolean;
    /** Minimum quantity required (`line.minQty * setCount`) when mandatory. */
    minQty: number;
    /** Component GST-inclusive unit sale price frozen at sale time. */
    unitPriceIncl: number;
    taxRate: number;
    /** Original GST-inclusive bundle discount share attributed to this line at sale. */
    origBundleDiscountIncl: number;
    /** Original pre-tax bundle discount stored in VoucherInventoryLine.bundleDiscountAmt. */
    origBundleDiscountExcl: number;
}

export interface VoucherBundleSnapshotKit {
    kitGroupId: string;
    bundleId: number | null;
    bundleProductId: number;
    bundleName: string;
    setCount: number;
    discountType: BundleDiscountType;
    discountValue: number;
    minKeepPercent: number;
    fullSumIncl: number;
    origDiscountIncl: number;
    lines: VoucherBundleSnapshotLine[];
}

export interface VoucherBundleSnapshotDoc {
    version: 1;
    kits: VoucherBundleSnapshotKit[];
}

/**
 * Frozen snapshot saved on TicketOrderLine.bundleSnapshotJson at online checkout.
 * Note monetary amounts for storefront orders live in integer paise on TicketOrderLine,
 * plus exact rule metadata for Confirm → Reserve and Fulfil → Invoice explosion.
 */
export interface OrderBundleSnapshotLine {
    productId: number;
    name: string;
    sku: string | null;
    unit: string;
    qtyPerSet: number;
    isMandatory: boolean;
    minQty: number;
    unitPricePaise: number;
    taxRate: number;
    weightKg: number | null;
    lengthCm: number | null;
    breadthCm: number | null;
    heightCm: number | null;
}

export interface OrderBundleSnapshot {
    version: 1;
    bundleId: number;
    bundleProductId: number;
    bundleName: string;
    discountType: BundleDiscountType;
    discountValue: number;
    minKeepPercent: number;
    componentSumPaisePerSet: number;
    discountPaisePerSet: number;
    bundlePricePaisePerSet: number;
    lines: OrderBundleSnapshotLine[];
}

export function round2(n: number): number {
    if (!Number.isFinite(n)) return 0;
    return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function exclFromIncl(incl: number, taxRate: number): number {
    if (!Number.isFinite(incl) || incl <= 0) return 0;
    const t = Number.isFinite(taxRate) && taxRate > 0 ? taxRate : 0;
    return round2(incl / (1 + t / 100));
}

export function inclFromExcl(excl: number, taxRate: number): number {
    if (!Number.isFinite(excl) || excl <= 0) return 0;
    const t = Number.isFinite(taxRate) && taxRate > 0 ? taxRate : 0;
    return round2(excl * (1 + t / 100));
}

/**
 * Computed live availability for a virtual bundle from component stocks:
 *   min_i floor(max(0, stock_i - reserved_i) / qty_i)
 * Note: components do NOT go negative here — reserved may temporarily exceed
 * stock on oversold lines so each component clamps at 0.
 */
export function computeBundleAvailability(
    lines: ReadonlyArray<{ productId: number; qty: number; stock?: number | null; reserved?: number | null }>,
    stockMap?: ReadonlyMap<number, BundleStockSource>,
): { availableSets: number; inStock: boolean; limitingProductId: number | null } {
    if (!lines.length) {
        return { availableSets: 0, inStock: false, limitingProductId: null };
    }
    let minSets = Infinity;
    let limitingProductId: number | null = null;
    for (const line of lines) {
        const q = Number(line.qty);
        if (!Number.isFinite(q) || q <= 0) {
            return { availableSets: 0, inStock: false, limitingProductId: line.productId };
        }
        const src = stockMap?.get(line.productId);
        const rawStock = Number(src?.stock ?? line.stock ?? 0);
        const rawReserved = Number(src?.reserved ?? line.reserved ?? 0);
        const free = Math.max(0, (Number.isFinite(rawStock) ? rawStock : 0) - (Number.isFinite(rawReserved) ? rawReserved : 0));
        // Small float epsilon prevents 4.000 / 1.000 becoming 3 if representation jitters
        const sets = Math.floor((free + 1e-9) / q);
        if (sets < minSets) {
            minSets = sets;
            limitingProductId = line.productId;
        }
    }
    const availableSets = Number.isFinite(minSets) && minSets > 0 ? minSets : 0;
    return { availableSets, inStock: availableSets > 0, limitingProductId };
}

/**
 * Compute GST-inclusive bundle sum, discount, final price, effective % and weight
 * for `setCount` kits (defaults to 1).
 */
export function computeBundlePricing(
    def: {
        discountType: BundleDiscountType;
        discountValue: number;
        lines: ReadonlyArray<BundleLineSpec>;
    },
    stockMap?: ReadonlyMap<number, BundleStockSource>,
    setCount = 1,
): BundlePricingSummary {
    const sets = Number.isFinite(setCount) && setCount > 0 ? setCount : 1;
    let componentSumIncl = 0;
    let totalWeightKg = 0;

    for (const line of def.lines) {
        const lineQty = Number(line.qty) * sets;
        const unitIncl = Math.max(0, Number(line.unitPriceIncl) || 0);
        componentSumIncl = round2(componentSumIncl + round2(lineQty * unitIncl));
        const w = Number(line.weightKg ?? 0);
        if (Number.isFinite(w) && w > 0) {
            totalWeightKg += lineQty * w;
        }
    }

    const rawDiscVal = Math.max(0, Number(def.discountValue) || 0);
    let discountIncl = 0;
    if (componentSumIncl > 0 && rawDiscVal > 0) {
        if (def.discountType === "PERCENT") {
            const pct = Math.min(100, rawDiscVal);
            discountIncl = round2((componentSumIncl * pct) / 100);
        } else {
            discountIncl = Math.min(componentSumIncl, round2(rawDiscVal * sets));
        }
    }
    discountIncl = Math.min(componentSumIncl, Math.max(0, discountIncl));
    const bundlePriceIncl = round2(Math.max(0, componentSumIncl - discountIncl));
    const effectivePercent = componentSumIncl > 0
        ? round2((discountIncl / componentSumIncl) * 100)
        : 0;

    const avail = computeBundleAvailability(def.lines, stockMap);

    return {
        componentSumIncl,
        discountIncl,
        bundlePriceIncl,
        effectivePercent,
        availableSets: avail.availableSets,
        inStock: avail.inStock,
        limitingProductId: avail.limitingProductId,
        totalWeightKg: Math.round(totalWeightKg * 1000) / 1000,
    };
}

/**
 * Split a GST-inclusive bundle discount amount `totalDiscountIncl` across
 * lines proportionally to each line's `grossIncl`, placing rounding remainder
 * on the last active line, then converting each line's share to pre-tax
 * `discountExcl = round2(shareIncl / (1 + taxRate / 100))`.
 */
export function splitBundleDiscountProportional(
    lines: ReadonlyArray<{ productId: number; grossIncl: number; grossExcl: number; taxRate: number }>,
    totalDiscountIncl: number,
): Array<{ productId: number; shareIncl: number; discountExcl: number }> {
    const activeTotalIncl = lines.reduce((s, l) => s + Math.max(0, l.grossIncl), 0);
    const clampedTotal = Math.min(round2(activeTotalIncl), Math.max(0, round2(totalDiscountIncl)));

    if (clampedTotal <= 0 || activeTotalIncl <= 0 || lines.length === 0) {
        return lines.map((l) => ({ productId: l.productId, shareIncl: 0, discountExcl: 0 }));
    }

    // Last line index that actually has positive value absorbs any 1-paisa remainder
    let lastPositiveIdx = -1;
    for (let i = 0; i < lines.length; i++) {
        if (lines[i].grossIncl > 0) lastPositiveIdx = i;
    }

    let allocatedIncl = 0;
    return lines.map((l, idx) => {
        const grossIncl = Math.max(0, l.grossIncl);
        if (grossIncl <= 0 || idx > lastPositiveIdx) {
            return { productId: l.productId, shareIncl: 0, discountExcl: 0 };
        }
        const shareIncl = idx === lastPositiveIdx
            ? round2(Math.max(0, clampedTotal - allocatedIncl))
            : Math.min(round2(grossIncl), round2((clampedTotal * grossIncl) / activeTotalIncl));
        allocatedIncl = round2(allocatedIncl + shareIncl);
        const taxRate = Number.isFinite(l.taxRate) && l.taxRate > 0 ? l.taxRate : 0;
        const rawExcl = exclFromIncl(shareIncl, taxRate);
        const discountExcl = Math.min(round2(Math.max(0, l.grossExcl)), rawExcl);
        return { productId: l.productId, shareIncl, discountExcl };
    });
}

export interface BundleRuleEvalLineInput {
    productId: number;
    qty: number;
    /** Optional unit price override; defaults to snapshot line's unitPriceIncl. */
    unitPriceIncl?: number;
    taxRate?: number;
}

export interface BundleRuleEvalResult {
    isValid: boolean;
    reason: string | null;
    fullSumIncl: number;
    /** Kept value across original-bundle components capped at each line's fullQty. */
    eligibleKeptIncl: number;
    /** Raw kept value of kit lines before discount (qty * unitPriceIncl). */
    keptGrossIncl: number;
    keptPercent: number;
    allowedDiscountIncl: number;
    perLine: Array<{
        productId: number;
        qty: number;
        grossIncl: number;
        grossExcl: number;
        shareIncl: number;
        discountExcl: number;
    }>;
}

/**
 * Evaluate the live bundle rule for a group of lines belonging to one `kitGroupId`:
 *   1. Every mandatory component present with `qty >= minQty`.
 *   2. Eligible kept value >= `minKeepPercent%` of `fullSumIncl`.
 * If BOTH pass: bundle stays intact and discount is proportionally scaled by
 * `eligibleKeptIncl / fullSumIncl` (for both FIXED and PERCENT bundles) and
 * split proportionally across kept lines.
 * If EITHER fails: bundle breaks (`isValid = false`, `allowedDiscountIncl = 0`).
 */
export function evaluateBundleRuleForLines(
    snapshot: VoucherBundleSnapshotKit,
    currentLines: ReadonlyArray<BundleRuleEvalLineInput>,
): BundleRuleEvalResult {
    const qtyByProduct = new Map<number, number>();
    for (const cl of currentLines) {
        const q = Number(cl.qty);
        if (Number.isFinite(q) && q > 0) {
            qtyByProduct.set(cl.productId, (qtyByProduct.get(cl.productId) ?? 0) + q);
        }
    }

    const fullSumIncl = round2(
        snapshot.fullSumIncl > 0
            ? snapshot.fullSumIncl
            : snapshot.lines.reduce((s, l) => s + round2(l.fullQty * l.unitPriceIncl), 0),
    );

    if (currentLines.length === 0 || qtyByProduct.size === 0 || fullSumIncl <= 0) {
        return {
            isValid: false,
            reason: "No bundle items remain",
            fullSumIncl,
            eligibleKeptIncl: 0,
            keptGrossIncl: 0,
            keptPercent: 0,
            allowedDiscountIncl: 0,
            perLine: [],
        };
    }

    let missingReason: string | null = null;
    let eligibleKeptIncl = 0;
    const snapByPid = new Map<number, VoucherBundleSnapshotLine>();

    for (const sl of snapshot.lines) {
        snapByPid.set(sl.productId, sl);
        const keptQty = qtyByProduct.get(sl.productId) ?? 0;
        if (sl.isMandatory && keptQty + 1e-9 < sl.minQty) {
            if (!missingReason) {
                missingReason = `${sl.name ?? `#${sl.productId}`} requires at least ${sl.minQty}`;
            }
        }
        const cappedQty = Math.min(keptQty, sl.fullQty);
        if (cappedQty > 0) {
            eligibleKeptIncl = round2(eligibleKeptIncl + round2(cappedQty * sl.unitPriceIncl));
        }
    }

    const keptPercent = fullSumIncl > 0 ? round2((eligibleKeptIncl / fullSumIncl) * 100) : 0;
    const minKeepPct = Math.max(0, Math.min(100, Number(snapshot.minKeepPercent) || 0));

    let isValid = true;
    let reason: string | null = null;
    if (missingReason) {
        isValid = false;
        reason = missingReason;
    } else if (keptPercent + 1e-6 < minKeepPct) {
        isValid = false;
        reason = `Kept bundle value (${keptPercent.toFixed(1)}%) is below minimum ${minKeepPct}%`;
    }

    const lineInputs = currentLines.map((cl) => {
        const snap = snapByPid.get(cl.productId);
        const unitIncl = cl.unitPriceIncl ?? snap?.unitPriceIncl ?? 0;
        const taxRate = cl.taxRate ?? snap?.taxRate ?? 0;
        const qty = Math.max(0, Number(cl.qty) || 0);
        // Bundle discount applies up to the bundled quantity (`fullQty`) per item;
        // extra qty beyond `fullQty` on a bill does not earn extra bundle discount.
        const eligibleQty = snap ? Math.min(qty, snap.fullQty) : 0;
        const eligibleLineIncl = round2(eligibleQty * unitIncl);
        const grossIncl = round2(qty * unitIncl);
        const unitExcl = exclFromIncl(unitIncl, taxRate);
        const grossExcl = round2(qty * unitExcl);
        return {
            productId: cl.productId,
            qty,
            taxRate,
            eligibleLineIncl,
            eligibleLineExcl: round2(eligibleQty * unitExcl),
            grossIncl,
            grossExcl,
        };
    });

    const keptGrossIncl = round2(lineInputs.reduce((s, l) => s + l.grossIncl, 0));

    let allowedDiscountIncl = 0;
    if (isValid) {
        const keepRatio = Math.min(1, Math.max(0, eligibleKeptIncl / fullSumIncl));
        allowedDiscountIncl = Math.min(eligibleKeptIncl, round2(snapshot.origDiscountIncl * keepRatio));
    }

    const split = splitBundleDiscountProportional(
        lineInputs.map((l) => ({
            productId: l.productId,
            grossIncl: l.eligibleLineIncl,
            grossExcl: l.eligibleLineExcl,
            taxRate: l.taxRate,
        })),
        allowedDiscountIncl,
    );

    const perLine = lineInputs.map((l, idx) => ({
        productId: l.productId,
        qty: l.qty,
        grossIncl: l.grossIncl,
        grossExcl: l.grossExcl,
        shareIncl: split[idx]?.shareIncl ?? 0,
        discountExcl: split[idx]?.discountExcl ?? 0,
    }));

    return {
        isValid,
        reason,
        fullSumIncl,
        eligibleKeptIncl,
        keptGrossIncl,
        keptPercent,
        allowedDiscountIncl,
        perLine,
    };
}

/** Build a frozen VoucherBundleSnapshotKit when exploding a bundle onto a bill/order/invoice. */
export function buildVoucherBundleSnapshotKit(
    kitGroupId: string,
    def: BundleDefinitionDTO,
    setCount = 1,
): VoucherBundleSnapshotKit {
    const sets = Number.isFinite(setCount) && setCount > 0 ? setCount : 1;
    const pricing = computeBundlePricing(def, undefined, sets);
    const rawLines = def.lines.map((l) => {
        const fullQty = round2(l.qty * sets);
        const unitIncl = Math.max(0, Number(l.unitPriceIncl) || 0);
        const taxRate = Math.max(0, Number(l.taxRate ?? 0) || 0);
        const grossIncl = round2(fullQty * unitIncl);
        const unitExcl = exclFromIncl(unitIncl, taxRate);
        return {
            line: l,
            fullQty,
            minQty: round2(l.minQty * sets),
            unitIncl,
            taxRate,
            grossIncl,
            grossExcl: round2(fullQty * unitExcl),
        };
    });

    const split = splitBundleDiscountProportional(
        rawLines.map((r) => ({
            productId: r.line.productId,
            grossIncl: r.grossIncl,
            grossExcl: r.grossExcl,
            taxRate: r.taxRate,
        })),
        pricing.discountIncl,
    );

    return {
        kitGroupId,
        bundleId: def.id,
        bundleProductId: def.productId,
        bundleName: def.productName,
        setCount: sets,
        discountType: def.discountType,
        discountValue: def.discountValue,
        minKeepPercent: def.minKeepPercent,
        fullSumIncl: pricing.componentSumIncl,
        origDiscountIncl: pricing.discountIncl,
        lines: rawLines.map((r, i) => ({
            productId: r.line.productId,
            name: r.line.name,
            fullQty: r.fullQty,
            isMandatory: r.line.isMandatory,
            minQty: r.minQty,
            unitPriceIncl: r.unitIncl,
            taxRate: r.taxRate,
            origBundleDiscountIncl: split[i]?.shareIncl ?? 0,
            origBundleDiscountExcl: split[i]?.discountExcl ?? 0,
        })),
    };
}

export interface ReturnClawBackLineInput {
    productId: number;
    /** Remaining qty on this kit line AFTER all previous returns AND this return. */
    keptAfterQty: number;
    /** Original sold qty on this invoice kit line. */
    soldQty: number;
    /** Original pre-tax bundle discount stored on the sold line. */
    origBundleDiscountExcl: number;
    taxRate: number;
}

export interface ReturnClawBackResult {
    kitGroupId: string;
    bundleName: string;
    /** True if after this return, remaining items no longer stay a bundle (unless 0 items kept). */
    bundleBroken: boolean;
    /** Reason why bundle broke or adjusted. */
    reason: string | null;
    /** Original GST-inclusive bundle discount enjoyed by the items remaining AFTER this return. */
    keptOrigDiscountIncl: number;
    /** GST-inclusive bundle discount allowed for those remaining items under the bundle rule. */
    keptAllowedDiscountIncl: number;
    /** Cumulative claw-back required given what remains AFTER this return. */
    targetCumClawBackIncl: number;
    /** Already clawed back by prior returns against this `kitGroupId`. */
    priorClawBackIncl: number;
    /**
     * Net GST-inclusive adjustment on THIS return:
     *   > 0  => deduct from customer refund (bundle broke or shrank unevenly)
     *   < 0  => restore prior claw-back to customer refund (e.g. remaining items now all returned too)
     *   0    => no claw-back adjustment
     */
    netAdjustmentIncl: number;
    /** Weighted GST rate (%) of kept items so refund tax adjustment mirrors lost revenue tax. */
    weightedTaxRate: number;
    /** Pre-tax portion of `netAdjustmentIncl`. */
    netAdjustmentExcl: number;
    /** Tax portion of `netAdjustmentIncl`. */
    netAdjustmentTax: number;
}

/**
 * Calculate bundle discount claw-back (or restoration when completing a multi-step
 * full return) for one `kitGroupId` during a Sales Return / POS Return.
 */
export function computeKitReturnClawBack(params: {
    snapshot: VoucherBundleSnapshotKit;
    linesAfterReturn: ReadonlyArray<ReturnClawBackLineInput>;
    priorClawBackIncl?: number;
}): ReturnClawBackResult {
    const { snapshot, linesAfterReturn } = params;
    const priorClawBackIncl = round2(Math.max(0, Number(params.priorClawBackIncl ?? 0) || 0));

    const kept = linesAfterReturn.filter((l) => l.keptAfterQty > 1e-6);

    if (kept.length === 0) {
        // Every item from this kit is now returned -> customer kept 0 discount,
        // so any previously deducted claw-back must be restored cleanly.
        const netAdjustmentIncl = round2(0 - priorClawBackIncl);
        const weightedTaxRate = computeWeightedTaxRateFromSnapshot(snapshot);
        const netAdjustmentExcl = round2(netAdjustmentIncl / (1 + weightedTaxRate / 100));
        const netAdjustmentTax = round2(netAdjustmentIncl - netAdjustmentExcl);
        return {
            kitGroupId: snapshot.kitGroupId,
            bundleName: snapshot.bundleName,
            bundleBroken: false,
            reason: priorClawBackIncl > 0 ? "Full kit returned — prior claw-back restored" : null,
            keptOrigDiscountIncl: 0,
            keptAllowedDiscountIncl: 0,
            targetCumClawBackIncl: 0,
            priorClawBackIncl,
            netAdjustmentIncl,
            weightedTaxRate,
            netAdjustmentExcl,
            netAdjustmentTax,
        };
    }

    const snapByPid = new Map(snapshot.lines.map((l) => [l.productId, l]));

    let keptOrigDiscountIncl = 0;
    let taxWeightedBase = 0;
    let taxWeightedSum = 0;

    for (const kl of kept) {
        const snap = snapByPid.get(kl.productId);
        const soldQty = kl.soldQty > 0 ? kl.soldQty : (snap?.fullQty ?? 0);
        const ratio = soldQty > 0 ? Math.min(1, kl.keptAfterQty / soldQty) : 0;
        const origLineDiscIncl = kl.origBundleDiscountExcl > 0
            ? inclFromExcl(kl.origBundleDiscountExcl, kl.taxRate)
            : 0;
        keptOrigDiscountIncl = round2(keptOrigDiscountIncl + round2(origLineDiscIncl * ratio));

        const rateIncl = snap?.unitPriceIncl ?? 0;
        const wBase = round2(kl.keptAfterQty * rateIncl);
        taxWeightedBase += wBase;
        taxWeightedSum += wBase * (Number.isFinite(kl.taxRate) ? kl.taxRate : (snap?.taxRate ?? 0));
    }

    const ruleAfter = evaluateBundleRuleForLines(
        snapshot,
        kept.map((kl) => ({ productId: kl.productId, qty: kl.keptAfterQty, taxRate: kl.taxRate })),
    );

    const keptAllowedDiscountIncl = ruleAfter.isValid ? ruleAfter.allowedDiscountIncl : 0;
    const rawDiff = round2(keptOrigDiscountIncl - keptAllowedDiscountIncl);
    // Absorb sub-paisa/line excl->incl conversion rounding noise while bundle stays valid.
    const targetCumClawBackIncl = ruleAfter.isValid && Math.abs(rawDiff) <= 0.05
        ? 0
        : round2(Math.max(0, rawDiff));
    const netAdjustmentIncl = round2(targetCumClawBackIncl - priorClawBackIncl);

    const weightedTaxRate = taxWeightedBase > 0
        ? round2(taxWeightedSum / taxWeightedBase)
        : computeWeightedTaxRateFromSnapshot(snapshot);
    const netAdjustmentExcl = round2(netAdjustmentIncl / (1 + weightedTaxRate / 100));
    const netAdjustmentTax = round2(netAdjustmentIncl - netAdjustmentExcl);

    return {
        kitGroupId: snapshot.kitGroupId,
        bundleName: snapshot.bundleName,
        bundleBroken: !ruleAfter.isValid,
        reason: ruleAfter.isValid ? null : ruleAfter.reason,
        keptOrigDiscountIncl,
        keptAllowedDiscountIncl,
        targetCumClawBackIncl,
        priorClawBackIncl,
        netAdjustmentIncl,
        weightedTaxRate,
        netAdjustmentExcl,
        netAdjustmentTax,
    };
}

function computeWeightedTaxRateFromSnapshot(snapshot: VoucherBundleSnapshotKit): number {
    let base = 0;
    let sum = 0;
    for (const l of snapshot.lines) {
        const lineBase = l.fullQty * l.unitPriceIncl;
        base += lineBase;
        sum += lineBase * (Number.isFinite(l.taxRate) ? l.taxRate : 0);
    }
    return base > 0 ? round2(sum / base) : 0;
}

/**
 * Charge title prefix / meta tag persisted in `VoucherDetail.settlementJson.charges`
 * on `SALE_RETURN` vouchers when a kit partial return triggers (or restores) a
 * bundle discount claw-back.
 */
export const BUNDLE_CLAWBACK_CHARGE_KIND = "BUNDLE_CLAWBACK" as const;

export interface PrintableLineLike {
    name: string;
    qty: number;
    unit?: string;
    rate?: number;
    amount: number;
    taxAmount?: number;
    taxRate?: number;
    discountAmt?: number;
    bundleDiscountAmt?: number;
    kitGroupId?: string | null;
    bundleName?: string | null;
    hsnCode?: string | null;
    warrantyLabel?: string | null;
    isFree?: boolean;
    [key: string]: unknown;
}

export type PrintDisplayRow<T extends PrintableLineLike> =
    | { kind: "SINGLE"; item: T }
    | {
        kind: "BUNDLE_HEADING";
        kitGroupId: string;
        bundleName: string;
        bundleNetTotal: number;
        bundleDiscountTotalIncl: number;
        items: T[];
    }
    | {
        kind: "BUNDLE_SET";
        kitGroupId: string;
        bundleName: string;
        qty: number;
        rate: number;
        amount: number;
        taxAmount: number;
        bundleDiscountAmt: number;
        items: T[];
    };

/**
 * Shape invoice/receipt items for print modes:
 *   - `HEADING`  => emit a `BUNDLE_HEADING` group containing all kit lines
 *   - `SET_ONLY` => collapse the kit lines into a single `BUNDLE_SET` row
 * Lines with `kitGroupId == null` stay `SINGLE`. Preserves original order by
 * emitting each kit group at the position of its first line.
 */
export function groupPrintLinesByBundle<T extends PrintableLineLike>(
    items: ReadonlyArray<T>,
    mode: BundlePrintMode = "HEADING",
): Array<PrintDisplayRow<T>> {
    const groups = new Map<string, T[]>();
    for (const item of items) {
        if (!item.kitGroupId) continue;
        const arr = groups.get(item.kitGroupId);
        if (arr) arr.push(item);
        else groups.set(item.kitGroupId, [item]);
    }

    const emittedGroups = new Set<string>();
    const out: Array<PrintDisplayRow<T>> = [];

    for (const item of items) {
        const kg = item.kitGroupId;
        if (!kg) {
            out.push({ kind: "SINGLE", item });
            continue;
        }
        if (emittedGroups.has(kg)) continue;
        emittedGroups.add(kg);

        const kitItems = groups.get(kg) ?? [item];
        const bundleName = kitItems.find((x) => x.bundleName)?.bundleName || "Product Bundle";
        const bundleNetTotal = round2(kitItems.reduce((s, x) => s + (Number(x.amount) || 0), 0));
        const bundleTaxTotal = round2(kitItems.reduce((s, x) => s + (Number(x.taxAmount) || 0), 0));
        const bundleDiscExcl = round2(kitItems.reduce((s, x) => s + (Number(x.bundleDiscountAmt) || 0), 0));
        const bundleDiscIncl = round2(
            kitItems.reduce(
                (s, x) => s + inclFromExcl(Number(x.bundleDiscountAmt) || 0, Number(x.taxRate) || 0),
                0,
            ),
        );

        if (mode === "SET_ONLY") {
            out.push({
                kind: "BUNDLE_SET",
                kitGroupId: kg,
                bundleName,
                qty: 1,
                rate: bundleNetTotal,
                amount: bundleNetTotal,
                taxAmount: bundleTaxTotal,
                bundleDiscountAmt: bundleDiscExcl,
                items: kitItems,
            });
        } else {
            out.push({
                kind: "BUNDLE_HEADING",
                kitGroupId: kg,
                bundleName,
                bundleNetTotal,
                bundleDiscountTotalIncl: bundleDiscIncl,
                items: kitItems,
            });
        }
    }

    return out;
}

/**
 * Adapter over `groupPrintLinesByBundle` for `ThermalReceiptLine[]` (`description`,
 * `quantity`, `discount`) used by A4 and thermal HTML renderers.
 */
export function groupThermalReceiptLinesByBundle<
    T extends {
        description: string;
        quantity: number;
        amount: number;
        taxAmount?: number | null;
        taxRate?: number | null;
        discount?: number | null;
        bundleDiscountAmt?: number | null;
        kitGroupId?: string | null;
        bundleName?: string | null;
    },
>(
    items: ReadonlyArray<T>,
    mode: BundlePrintMode = "HEADING",
): Array<PrintDisplayRow<T & PrintableLineLike>> {
    const wrapped: Array<T & PrintableLineLike> = items.map((x) => ({
        ...x,
        name: x.description,
        qty: x.quantity,
        taxAmount: x.taxAmount ?? undefined,
        taxRate: x.taxRate ?? undefined,
        discountAmt: x.discount ?? undefined,
        bundleDiscountAmt: x.bundleDiscountAmt ?? undefined,
    }));
    return groupPrintLinesByBundle(wrapped, mode);
}

export interface BundleComputableProduct {
    id: number;
    name?: string;
    sku?: string | null;
    stock?: number | null;
    reserved?: number | null;
    effectiveSalePricePaise?: number | null;
    pricePaise?: number | null;
    mrpPaise?: number | null;
    taxRate?: number | null;
    unit?: { code: string } | null;
    weightGrams?: number | null;
    bundle?: ProductBundleMeta | null;
}

/**
 * Convert a catalog/combobox product row with `bundle: ProductBundleMeta` +
 * a lookup map of component rows into a full `BundleDefinitionDTO`.
 */
export function bundleDefinitionFromCatalog<T extends BundleComputableProduct>(
    bundleProd: T,
    byId: ReadonlyMap<number, T>,
): BundleDefinitionDTO | null {
    const meta = bundleProd.bundle;
    if (!meta) return null;
    return {
        id: meta.id,
        productId: bundleProd.id,
        productName: bundleProd.name ?? `#${bundleProd.id}`,
        productSku: bundleProd.sku ?? null,
        discountType: meta.discountType,
        discountValue: meta.discountValue,
        minKeepPercent: meta.minKeepPercent,
        isActive: meta.isActive,
        lines: meta.lines.map((bl) => {
            const comp = byId.get(bl.productId);
            const paise = comp?.effectiveSalePricePaise ?? comp?.pricePaise ?? 0;
            return {
                productId: bl.productId,
                name: comp?.name ?? `#${bl.productId}`,
                sku: comp?.sku ?? null,
                unit: comp?.unit?.code ?? "PCS",
                qty: bl.qty,
                isMandatory: bl.isMandatory,
                minQty: bl.minQty,
                sortOrder: bl.sortOrder,
                unitPriceIncl: paise / 100,
                taxRate: comp?.taxRate ?? 0,
                stock: comp?.stock ?? 0,
                reserved: comp?.reserved ?? 0,
                weightKg: comp?.weightGrams != null ? comp.weightGrams / 1000 : null,
            };
        }),
    };
}

/**
 * Populate live computed `stock`, `availableToSell`, `effectiveSalePricePaise`,
 * `pricePaise`, `mrpPaise` on bundle rows from their component products in
 * the same list (plus optional fallback map for delta/partial server batches).
 */
export function withComputedBundleProducts<T extends BundleComputableProduct>(
    products: readonly T[],
    extraById?: ReadonlyMap<number, BundleComputableProduct>,
): T[] {
    const hasBundles = products.some((p) => p.bundle != null);
    if (!hasBundles) return [...products];

    const byId = new Map<number, BundleComputableProduct>();
    if (extraById) {
        for (const [k, v] of extraById) byId.set(k, v);
    }
    for (const p of products) byId.set(p.id, p);

    return products.map((p) => {
        const meta = p.bundle;
        if (!meta) return p;
        const lines: BundleLineSpec[] = meta.lines.map((bl) => {
            const comp = byId.get(bl.productId);
            const paise = comp?.effectiveSalePricePaise ?? comp?.pricePaise ?? 0;
            return {
                productId: bl.productId,
                qty: bl.qty,
                isMandatory: bl.isMandatory,
                minQty: bl.minQty,
                unitPriceIncl: paise / 100,
                taxRate: comp?.taxRate ?? 0,
                stock: comp?.stock ?? 0,
                reserved: comp?.reserved ?? 0,
                weightKg: comp?.weightGrams != null ? comp.weightGrams / 1000 : null,
            };
        });
        const summary = computeBundlePricing({
            discountType: meta.discountType,
            discountValue: meta.discountValue,
            lines,
        });
        const bundlePricePaise = Math.round(summary.bundlePriceIncl * 100);
        const componentSumPaise = Math.round(summary.componentSumIncl * 100);
        return {
            ...p,
            stock: summary.availableSets,
            reserved: 0,
            ...(Object.prototype.hasOwnProperty.call(p, "availableToSell")
                ? { availableToSell: summary.availableSets }
                : {}),
            effectiveSalePricePaise: bundlePricePaise,
            pricePaise: bundlePricePaise,
            mrpPaise: componentSumPaise,
        };
    });
}

