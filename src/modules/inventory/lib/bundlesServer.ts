/**
 * Server-side Prisma queries and integrity guards for virtual Product Bundles.
 */
import type { Prisma } from "@/generated/prisma/client";
import {
    BUNDLE_CLAWBACK_CHARGE_KIND,
    buildVoucherBundleSnapshotKit,
    BundleGuardError,
    computeBundleAvailability,
    computeBundlePricing,
    computeKitReturnClawBack,
    evaluateBundleRuleForLines,
    inclFromExcl,
    round2,
    type BundleDefinitionDTO,
    type BundleDiscountType,
    type BundleLineSpec,
    type ReturnClawBackResult,
    type VoucherBundleSnapshotDoc,
    type VoucherBundleSnapshotKit,
} from "./bundles";
import type { ChargeInput } from "@/shared/lib/accountancy/settlement";
import { resolveSalesReturnLedger } from "@/modules/accountancy/lib/postInvVoucher";
import { lineReturnKey, returnedSummaryForSale } from "@/modules/accountancy/lib/saleReturnGuard";
import { barcodeTagPaise, normalizeBarcodeBands, type BarcodeBand } from "@/shared/lib/pricing/barcodePrice";
import { chargeableUnitGrams, type Dims } from "@/modules/delivery/lib/chargeableWeight";
export { BundleGuardError };

export type BundleDb = Pick<
    Prisma.TransactionClient,
    "invBundle" | "invBundleLine" | "invProduct" | "orgDefaults"
>;

export const BUNDLE_LINE_PRODUCT_SELECT = {
    id: true,
    name: true,
    sku: true,
    slug: true,
    isActive: true,
    stock: true,
    reserved: true,
    allowBackorder: true,
    savedSalePricePaise: true,
    barcodeManualPaise: true,
    mrpPaise: true,
    effectiveSalePricePaise: true,
    weightGrams: true,
    lengthCm: true,
    breadthCm: true,
    heightCm: true,
    unit: { select: { code: true } },
    gstRate: { select: { rate: true } },
    group: { select: { gstRate: { select: { rate: true } } } },
} satisfies Prisma.InvProductSelect;

export const BUNDLE_WITH_LINES_INCLUDE = {
    product: {
        select: {
            id: true,
            name: true,
            sku: true,
            isActive: true,
        },
    },
    lines: {
        orderBy: [{ sortOrder: "asc" as const }, { id: "asc" as const }],
        include: {
            product: { select: BUNDLE_LINE_PRODUCT_SELECT },
        },
    },
} satisfies Prisma.InvBundleInclude;

export type RawBundleWithLines = Prisma.InvBundleGetPayload<{
    include: typeof BUNDLE_WITH_LINES_INCLUDE;
}>;

export function resolveComponentTaxRate(
    p: Pick<RawBundleWithLines["lines"][number]["product"], "gstRate" | "group">,
    orgDefaultGstRate = 0,
): number {
    if (p.gstRate?.rate != null) return Number(p.gstRate.rate);
    if (p.group?.gstRate?.rate != null) return Number(p.group.gstRate.rate);
    return Number.isFinite(orgDefaultGstRate) ? orgDefaultGstRate : 0;
}

/**
 * The price a bundle component sells at: its printed barcode tag (what the POS
 * line and the shop charge), else its effective sale price. One rule for the
 * Bundles screen, the counter's server check and the shop.
 */
export function bundleComponentPaise(
    c: Pick<RawBundleWithLines["lines"][number]["product"], "savedSalePricePaise" | "mrpPaise" | "barcodeManualPaise" | "effectiveSalePricePaise">,
    bands?: BarcodeBand[],
): number {
    return (bands ? barcodeTagPaise(c.savedSalePricePaise, c.mrpPaise, bands, c.barcodeManualPaise) : null)
        ?? c.effectiveSalePricePaise
        ?? 0;
}

export function toBundleDefinitionDTO(
    raw: RawBundleWithLines,
    orgDefaultGstRate = 0,
    bands?: BarcodeBand[],
): BundleDefinitionDTO {
    const lines: BundleLineSpec[] = raw.lines.map((l) => {
        const comp = l.product;
        const unitPriceIncl = bundleComponentPaise(comp, bands) / 100;
        return {
            productId: l.productId,
            name: comp.name,
            sku: comp.sku,
            unit: comp.unit?.code ?? "PCS",
            qty: Number(l.qty),
            isMandatory: l.isMandatory,
            minQty: Number(l.minQty),
            sortOrder: l.sortOrder,
            unitPriceIncl,
            taxRate: resolveComponentTaxRate(comp, orgDefaultGstRate),
            stock: comp.stock,
            reserved: comp.reserved,
            weightKg: comp.weightGrams != null ? comp.weightGrams / 1000 : null,
            lengthCm: comp.lengthCm,
            breadthCm: comp.breadthCm,
            heightCm: comp.heightCm,
        };
    });

    return {
        id: raw.id,
        productId: raw.productId,
        productName: raw.product.name,
        productSku: raw.product.sku,
        discountType: raw.discountType as BundleDiscountType,
        discountValue: Number(raw.discountValue),
        minKeepPercent: Number(raw.minKeepPercent),
        isActive: raw.isActive && raw.product.isActive,
        notes: raw.notes,
        lines,
    };
}

/** Barcode bands through the caller's own client (same rule as loadBarcodeBands). */
export async function loadBundleBands(
    db: Pick<Prisma.TransactionClient, "orgDefaults">,
): Promise<BarcodeBand[]> {
    const od = await db.orgDefaults.findUnique({ where: { id: 1 }, select: { barcodeBandsJson: true } });
    return normalizeBarcodeBands(od?.barcodeBandsJson);
}

export async function getOrgDefaultGstRate(
    db: Pick<Prisma.TransactionClient, "orgDefaults">,
): Promise<number> {
    const defaults = await db.orgDefaults.findFirst({
        select: { defaultGstRate: { select: { rate: true } } },
    });
    return defaults?.defaultGstRate?.rate != null ? Number(defaults.defaultGstRate.rate) : 0;
}

/**
 * Load all active (or all when `activeOnly = false`) bundle definitions, keyed by
 * `bundle.productId`. Single indexed query + single org-GST lookup.
 */
export async function loadBundleDefinitionsByProductId(
    db: Pick<Prisma.TransactionClient, "invBundle" | "orgDefaults">,
    options?: { productIds?: number[]; activeOnly?: boolean },
): Promise<Map<number, BundleDefinitionDTO>> {
    const activeOnly = options?.activeOnly ?? true;
    const productIds = options?.productIds;
    if (productIds && productIds.length === 0) return new Map();

    const [orgDefaultGst, bands, rows] = await Promise.all([
        getOrgDefaultGstRate(db),
        loadBundleBands(db),
        db.invBundle.findMany({
            where: {
                ...(activeOnly ? { isActive: true, product: { isActive: true } } : {}),
                ...(productIds ? { productId: { in: productIds } } : {}),
            },
            include: BUNDLE_WITH_LINES_INCLUDE,
        }),
    ]);

    const map = new Map<number, BundleDefinitionDTO>();
    for (const r of rows) {
        map.set(r.productId, toBundleDefinitionDTO(r, orgDefaultGst, bands));
    }
    return map;
}

export type BundleWriteValidationTx = Pick<
    Prisma.TransactionClient,
    | "invBundle"
    | "invBundleLine"
    | "invBom"
    | "invBomLine"
    | "invProduct"
    | "invStockLedger"
    | "stockReservation"
    | "voucherInventoryLine"
>;

/**
 * Verify a candidate virtual product can host an `InvBundle` definition:
 * no stock, no opening balance, no ledger / reservation / voucher history,
 * not used inside a BOM or inside another bundle's component list.
 */
export async function assertEligibleBundleHostProduct(
    tx: BundleWriteValidationTx,
    bundleProductId: number,
    ignoreBundleId?: number,
): Promise<void> {
    const prod = await tx.invProduct.findUnique({
        where: { id: bundleProductId },
        select: {
            id: true,
            name: true,
            stock: true,
            reserved: true,
            openingStock: true,
        },
    });
    if (!prod) {
        throw new BundleGuardError("Selected bundle product not found", 404);
    }
    if ((prod.stock != null && prod.stock !== 0) || prod.openingStock != null || prod.reserved !== 0) {
        throw new BundleGuardError(
            `"${prod.name}" already tracks physical stock or opening balance. Create or select a fresh virtual product with zero stock for a bundle.`,
            400,
        );
    }

    const [existingBundle, usedAsComponent, bomCount, bomLineCount, ledgerCount, resCount, vlineCount] = await Promise.all([
        tx.invBundle.findFirst({
            where: {
                productId: bundleProductId,
                ...(ignoreBundleId != null ? { id: { not: ignoreBundleId } } : {}),
            },
            select: { id: true },
        }),
        tx.invBundleLine.count({
            where: {
                productId: bundleProductId,
                ...(ignoreBundleId != null ? { bundleId: { not: ignoreBundleId } } : {}),
            },
        }),
        tx.invBom.count({ where: { outputProductId: bundleProductId } }),
        tx.invBomLine.count({ where: { productId: bundleProductId } }),
        tx.invStockLedger.count({ where: { productId: bundleProductId } }),
        tx.stockReservation.count({ where: { productId: bundleProductId, status: "HELD" } }),
        tx.voucherInventoryLine.count({ where: { productId: bundleProductId } }),
    ]);

    if (existingBundle) {
        throw new BundleGuardError(`"${prod.name}" already has a Bundle definition.`, 409);
    }
    if (usedAsComponent > 0) {
        throw new BundleGuardError(`"${prod.name}" is already a component inside another bundle.`, 400);
    }
    if (bomCount > 0 || bomLineCount > 0) {
        throw new BundleGuardError(`"${prod.name}" is part of a manufacturing BOM and cannot be a virtual bundle.`, 400);
    }
    if (ledgerCount > 0 || resCount > 0 || vlineCount > 0) {
        throw new BundleGuardError(
            `"${prod.name}" already has stock ledger, order hold, or voucher history. Use a fresh product for the bundle.`,
            400,
        );
    }
}

/**
 * Verify component list has no duplicates, does not include the bundle's own
 * product, and contains only regular stock items (no nested bundles).
 */
export async function assertValidBundleLines(
    tx: Pick<Prisma.TransactionClient, "invBundle" | "invProduct">,
    bundleProductId: number,
    lines: ReadonlyArray<{ productId: number }>,
): Promise<void> {
    const seen = new Set<number>();
    for (const l of lines) {
        if (l.productId === bundleProductId) {
            throw new BundleGuardError("A bundle cannot include its own bundle product as a component.", 400);
        }
        if (seen.has(l.productId)) {
            throw new BundleGuardError("Duplicate component item in bundle lines — adjust its quantity instead.", 400);
        }
        seen.add(l.productId);
    }

    const compIds = Array.from(seen);
    const [existingProducts, nestedBundles] = await Promise.all([
        tx.invProduct.findMany({ where: { id: { in: compIds } }, select: { id: true } }),
        tx.invBundle.findMany({
            where: { productId: { in: compIds } },
            select: { product: { select: { name: true } } },
        }),
    ]);

    if (existingProducts.length !== compIds.length) {
        throw new BundleGuardError("One or more selected component products were not found.", 400);
    }
    if (nestedBundles.length > 0) {
        const names = nestedBundles.map((b) => b.product.name).join(", ");
        throw new BundleGuardError(
            `Nested bundles are not supported (${names} is already a bundle).`,
            400,
        );
    }
}

/**
 * Reject any attempt to give a virtual Bundle product physical stock, stock-ledger
 * movements, manufacturing BOMs, transfers, or purchases.
 */
export async function assertProductsNotBundles(
    db: Pick<Prisma.TransactionClient, "invBundle">,
    productIds: number[],
    actionLabel: string,
): Promise<void> {
    const uniqueIds = Array.from(new Set(productIds.filter((id) => Number.isFinite(id) && id > 0)));
    if (uniqueIds.length === 0) return;

    const hits = await db.invBundle.findMany({
        where: { productId: { in: uniqueIds } },
        select: { productId: true, product: { select: { name: true } } },
    });
    if (hits.length > 0) {
        const names = hits.map((h) => h.product.name).join(", ");
        throw new BundleGuardError(
            `${names}: virtual bundle product cannot be used in ${actionLabel} (availability is computed dynamically from components).`,
            400,
        );
    }
}

export interface BundleAwareInputLine {
    productId: number;
    quantity: number;
    rate?: number;
    unitPrice?: number;
    taxRate?: number;
    kitGroupId?: string | null;
    bundleId?: number | null;
    bundleName?: string | null;
    bundleDiscountAmt?: number | null;
}

export interface ResolvedBundleLinesResult<T extends BundleAwareInputLine> {
    lines: Array<T & {
        kitGroupId: string | null;
        bundleId: number | null;
        bundleName: string | null;
        bundleDiscountAmt: number;
    }>;
    snapshotDoc: VoucherBundleSnapshotDoc | null;
}

/**
 * Validate and authoritatively compute per-line bundle discounts and snapshot
 * metadata for Sale / POS / Quote / Order vouchers:
 *   - Blocks any un-exploded virtual bundle product sitting directly on a line
 *   - Groups exploded lines by `kitGroupId` and evaluates each kit's live rule
 *   - Valid kits keep their tag + proportionally split pre-tax `bundleDiscountAmt`
 *   - Broken kits lose their bundle tag + get ₹0 bundle discount (ordinary items)
 */
/**
 * Sets in one kit, from the lines themselves: the most any component line
 * covers (`floor(qty / qtyPerSet)`, at least 1). Taking the max means removing
 * or reducing one line never shrinks the set count — the rule then judges it.
 */
export function deriveKitSetCount(
    def: Pick<BundleDefinitionDTO, "lines">,
    kitLines: ReadonlyArray<{ productId: number; quantity: number }>,
): number {
    let sets = 1;
    for (const bl of def.lines) {
        if (!(bl.qty > 0)) continue;
        const q = kitLines
            .filter((l) => l.productId === bl.productId)
            .reduce((s, l) => s + (Number(l.quantity) || 0), 0);
        sets = Math.max(sets, Math.floor((q + 1e-9) / bl.qty));
    }
    return sets;
}

export async function resolveAndValidateBundleLines<T extends BundleAwareInputLine>(
    db: Pick<Prisma.TransactionClient, "invBundle" | "orgDefaults">,
    rawLines: readonly T[],
    clientSnapshot?: VoucherBundleSnapshotDoc | null,
    /**
     * Snapshot already saved on the server (the voucher / order being edited).
     * Its kits stay frozen at their sale-time terms. Every other kit is rebuilt
     * from the Bundle master — the client's snapshot never sets a discount,
     * a minimum %, or a mandatory flag; it only names a kit's bundleId.
     */
    trustedSnapshot?: VoucherBundleSnapshotDoc | null,
): Promise<ResolvedBundleLinesResult<T>> {
    await assertProductsNotBundles(
        db,
        rawLines.map((l) => l.productId),
        "voucher/sale lines (must be exploded into components)",
    );

    const kitIds = Array.from(
        new Set(rawLines.map((l) => l.kitGroupId).filter((kg): kg is string => !!kg && kg.trim().length > 0)),
    );

    if (kitIds.length === 0) {
        return {
            lines: rawLines.map((l) => ({
                ...l,
                kitGroupId: null,
                bundleId: null,
                bundleName: null,
                bundleDiscountAmt: 0,
            })),
            snapshotDoc: null,
        };
    }

    const trustedKits = new Map<string, VoucherBundleSnapshotKit>(
        (trustedSnapshot?.kits ?? []).map((k) => [k.kitGroupId, k]),
    );
    // Client snapshot is used ONLY to learn which bundle a kit is.
    const clientBundleIdByKit = new Map<string, number>();
    for (const k of clientSnapshot?.kits ?? []) {
        if (k?.kitGroupId && k.bundleId != null) clientBundleIdByKit.set(k.kitGroupId, Number(k.bundleId));
    }
    const bundleIdForKit = (kg: string): number | null => {
        const fromLine = rawLines.find((l) => l.kitGroupId === kg && l.bundleId != null)?.bundleId;
        const id = fromLine != null ? Number(fromLine) : clientBundleIdByKit.get(kg);
        return id != null && Number.isFinite(id) && id > 0 ? id : null;
    };

    const missingBundleIds = Array.from(
        new Set(
            kitIds
                .filter((kg) => !trustedKits.has(kg))
                .map(bundleIdForKit)
                .filter((id): id is number => id != null),
        ),
    );
    const dbBundlesById = new Map<number, BundleDefinitionDTO>();
    if (missingBundleIds.length > 0) {
        const [orgGst, bands, rows] = await Promise.all([
            getOrgDefaultGstRate(db),
            loadBundleBands(db),
            db.invBundle.findMany({
                where: { id: { in: missingBundleIds } },
                include: BUNDLE_WITH_LINES_INCLUDE,
            }),
        ]);
        for (const r of rows) {
            dbBundlesById.set(r.id, toBundleDefinitionDTO(r, orgGst, bands));
        }
    }

    const perLineResult = rawLines.map((l) => ({
        ...l,
        kitGroupId: null as string | null,
        bundleId: null as number | null,
        bundleName: null as string | null,
        bundleDiscountAmt: 0,
    }));
    const cleanKits: VoucherBundleSnapshotKit[] = [];

    for (const kg of kitIds) {
        const indices: number[] = [];
        for (let i = 0; i < rawLines.length; i++) {
            if (rawLines[i].kitGroupId === kg) indices.push(i);
        }
        if (indices.length === 0) continue;

        let snap = trustedKits.get(kg) ?? null;
        if (!snap) {
            const bid = bundleIdForKit(kg);
            const def = bid != null ? dbBundlesById.get(bid) : undefined;
            if (def && def.isActive) {
                const sets = deriveKitSetCount(def, indices.map((idx) => rawLines[idx]));
                snap = buildVoucherBundleSnapshotKit(kg, def, sets);
            }
        }
        if (!snap) continue;

        const evalRes = evaluateBundleRuleForLines(
            snap,
            indices.map((idx) => {
                const l = rawLines[idx];
                const taxRate = Number(l.taxRate ?? 0) || 0;
                const unitRateExcl = Number(l.unitPrice ?? l.rate ?? 0) || 0;
                return {
                    productId: l.productId,
                    qty: Number(l.quantity) || 0,
                    unitPriceIncl: inclFromExcl(unitRateExcl, taxRate),
                    taxRate,
                };
            }),
        );

        if (!evalRes.isValid) {
            // Rule broken -> ordinary items with ₹0 bundle discount.
            continue;
        }

        const resolvedLinesForSnap: VoucherBundleSnapshotKit["lines"] = snap.lines.map((sl) => ({ ...sl }));
        indices.forEach((idx, pos) => {
            const discountExcl = round2(evalRes.perLine[pos]?.discountExcl ?? 0);
            perLineResult[idx].kitGroupId = kg;
            perLineResult[idx].bundleId = snap!.bundleId;
            perLineResult[idx].bundleName = snap!.bundleName;
            perLineResult[idx].bundleDiscountAmt = discountExcl;
        });

        cleanKits.push({
            ...snap,
            lines: resolvedLinesForSnap,
        });
    }

    return {
        lines: perLineResult,
        snapshotDoc: cleanKits.length > 0 ? { version: 1, kits: cleanKits } : null,
    };
}

export interface ShopBundleItem {
    productId: number;
    name: string;
    sku: string | null;
    slug: string | null;
    qty: number;
    unit: string;
    pricePaise: number;
    isMandatory: boolean;
    minQty: number;
    available: number | null;
    allowBackorder: boolean;
    taxRate: number;
    dims: Dims;
}

export interface ShopBundleOverride {
    bundleId: number;
    bundleProductId: number;
    bundleName: string;
    discountType: BundleDiscountType;
    discountValue: number;
    minKeepPercent: number;
    componentSumPaise: number;
    pricePaise: number;
    mrpPaise: number | null;
    bundleSavePaise: number;
    stock: number;
    weightGrams: number | null;
    bundleItems: ShopBundleItem[];
}

/**
 * Compute chargeable shipping weight (grams) of 1 bundle set across all
 * components using `chargeableUnitGrams(component.dims, fallbackGrams) * qty`.
 */
export function bundleChargeableGrams(
    bundle: Pick<ShopBundleOverride, "bundleItems">,
    fallbackGrams: number,
): number {
    let total = 0;
    for (const item of bundle.bundleItems) {
        total += chargeableUnitGrams(item.dims, fallbackGrams) * item.qty;
    }
    return Math.max(0, Math.round(total));
}

/**
 * Resolve storefront pricing, MRP (component sum), savings badge, live set
 * stock (`min floor((stock - reserved) / qty)`), weight sum, and component list
 * for a batch of candidate product IDs in a single indexed query.
 */
export async function loadBundleShopMap(
    db: Pick<Prisma.TransactionClient, "invBundle"> & Partial<Pick<Prisma.TransactionClient, "orgDefaults">>,
    productIds: number[],
    bands?: BarcodeBand[],
    options?: { includeInactive?: boolean },
): Promise<Map<number, ShopBundleOverride>> {
    const uniqueIds = Array.from(new Set(productIds.filter((id) => Number.isFinite(id) && id > 0)));
    if (uniqueIds.length === 0) return new Map();

    const includeInactive = options?.includeInactive ?? false;
    const [orgDefaultGst, rows] = await Promise.all([
        db.orgDefaults ? getOrgDefaultGstRate(db as Pick<Prisma.TransactionClient, "orgDefaults">) : Promise.resolve(0),
        db.invBundle.findMany({
            where: {
                productId: { in: uniqueIds },
                ...(includeInactive ? {} : { isActive: true, product: { isActive: true } }),
            },
            include: BUNDLE_WITH_LINES_INCLUDE,
        }),
    ]);

    const map = new Map<number, ShopBundleOverride>();
    for (const r of rows) {
        let componentMrpSumPaise = 0;
        let totalActualGrams = 0;
        const specLines: BundleLineSpec[] = [];
        const items: ShopBundleItem[] = [];

        for (const l of r.lines) {
            const c = l.product;
            const qty = Number(l.qty);
            const compPricePaise = bundleComponentPaise(c, bands);
            const compMrpPaise = c.mrpPaise ?? compPricePaise;
            componentMrpSumPaise += Math.round(compMrpPaise * qty);
            if (c.weightGrams != null && c.weightGrams > 0) {
                totalActualGrams += c.weightGrams * qty;
            }
            const dims: Dims = {
                weightGrams: c.weightGrams,
                lengthCm: c.lengthCm,
                breadthCm: c.breadthCm,
                heightCm: c.heightCm,
            };
            const available = c.stock == null ? null : Math.max(0, c.stock - (c.reserved ?? 0));
            const taxRate = resolveComponentTaxRate(c, orgDefaultGst);

            specLines.push({
                productId: c.id,
                name: c.name,
                sku: c.sku,
                unit: c.unit?.code ?? "PCS",
                qty,
                isMandatory: l.isMandatory,
                minQty: Number(l.minQty),
                sortOrder: l.sortOrder,
                unitPriceIncl: compPricePaise / 100,
                taxRate,
                stock: c.stock,
                reserved: c.reserved,
                weightKg: c.weightGrams != null ? c.weightGrams / 1000 : null,
                lengthCm: c.lengthCm,
                breadthCm: c.breadthCm,
                heightCm: c.heightCm,
            });
            items.push({
                productId: c.id,
                name: c.name,
                sku: c.sku,
                slug: c.slug,
                qty,
                unit: c.unit?.code ?? "PCS",
                pricePaise: compPricePaise,
                isMandatory: l.isMandatory,
                minQty: Number(l.minQty),
                available,
                allowBackorder: c.allowBackorder,
                taxRate,
                dims,
            });
        }

        const pricing = computeBundlePricing(
            {
                discountType: r.discountType as BundleDiscountType,
                discountValue: Number(r.discountValue),
                lines: specLines,
            },
            undefined,
            1,
        );
        const avail = computeBundleAvailability(specLines);
        const componentSumPaise = Math.round(pricing.componentSumIncl * 100);
        const bundleSavePaise = Math.round(pricing.discountIncl * 100);
        const pricePaise = Math.round(pricing.bundlePriceIncl * 100);
        const mrpPaise =
            bundleSavePaise > 0
                ? componentSumPaise
                : componentMrpSumPaise > 0
                  ? componentMrpSumPaise
                  : null;

        map.set(r.productId, {
            bundleId: r.id,
            bundleProductId: r.productId,
            bundleName: r.product.name,
            discountType: r.discountType as BundleDiscountType,
            discountValue: Number(r.discountValue),
            minKeepPercent: Number(r.minKeepPercent),
            componentSumPaise,
            pricePaise,
            mrpPaise,
            bundleSavePaise,
            stock: avail.availableSets,
            weightGrams: totalActualGrams > 0 ? Math.round(totalActualGrams) : null,
            bundleItems: items,
        });
    }

    return map;
}

export interface SaleReturnClawBackResult {
    results: ReturnClawBackResult[];
    netClawBackIncl: number;
    netClawBackExcl: number;
    netClawBackTax: number;
    charges: ChargeInput[];
}

/**
 * Authoritative server calculation of bundle claw-back / restoration charges
 * across every kit touched by a POS or Office `SALE_RETURN`.
 */
export async function computeSaleReturnClawBacks(
    db: Pick<Prisma.TransactionClient, "voucherDetail" | "voucherInventoryLine" | "$queryRaw">,
    params: {
        originalId: number;
        originalUniversalVoucherId: number | null;
        originalBundleSnapshotJson: unknown;
        returningLines: ReadonlyArray<{
            originalLineId?: number;
            productId: number;
            kitGroupId?: string | null;
            qty: number;
        }>;
        excludeReturnVoucherId?: number;
    },
): Promise<SaleReturnClawBackResult> {
    const empty: SaleReturnClawBackResult = {
        results: [],
        netClawBackIncl: 0,
        netClawBackExcl: 0,
        netClawBackTax: 0,
        charges: [],
    };
    const snapDoc = params.originalBundleSnapshotJson as VoucherBundleSnapshotDoc | null;
    if (!snapDoc || !Array.isArray(snapDoc.kits) || snapDoc.kits.length === 0) return empty;
    if (params.originalUniversalVoucherId == null) return empty;

    const [originalLines, priorSummary] = await Promise.all([
        db.voucherInventoryLine.findMany({
            where: { universalVoucherId: params.originalUniversalVoucherId },
            select: {
                id: true,
                productId: true,
                quantity: true,
                taxRate: true,
                bundleDiscountAmt: true,
                kitGroupId: true,
            },
        }),
        returnedSummaryForSale(db, params.originalId, {
            excludeReturnVoucherId: params.excludeReturnVoucherId,
        }),
    ]);

    const returningByOrigLineId = new Map<number, number>();
    const returningByKey = new Map<string, number>();
    for (const rl of params.returningLines) {
        const q = Number(rl.qty) || 0;
        if (!(q > 0)) continue;
        if (rl.originalLineId != null) {
            returningByOrigLineId.set(
                rl.originalLineId,
                (returningByOrigLineId.get(rl.originalLineId) ?? 0) + q,
            );
        } else {
            const k = lineReturnKey(rl.productId, rl.kitGroupId);
            returningByKey.set(k, (returningByKey.get(k) ?? 0) + q);
        }
    }

    const dupCounts = new Map<number, number>();
    for (const ol of originalLines) {
        dupCounts.set(ol.productId, (dupCounts.get(ol.productId) ?? 0) + 1);
    }
    const alreadyReturnedFor = (ol: (typeof originalLines)[number]) => {
        const k = lineReturnKey(ol.productId, ol.kitGroupId);
        if (priorSummary.byKey.has(k)) return priorSummary.byKey.get(k) ?? 0;
        if ((dupCounts.get(ol.productId) ?? 0) === 1 && !originalLines.some((x) => x.kitGroupId != null)) {
            return priorSummary.byProduct.get(ol.productId) ?? 0;
        }
        return 0;
    };

    const touchedResults: ReturnClawBackResult[] = [];
    for (const kitSnap of snapDoc.kits) {
        const kitLines = originalLines.filter((ol) => ol.kitGroupId === kitSnap.kitGroupId);
        if (kitLines.length === 0) continue;

        let anyReturningInKit = false;
        const linesAfterReturn = kitLines.map((ol) => {
            const k = lineReturnKey(ol.productId, ol.kitGroupId);
            const returningNow =
                returningByOrigLineId.get(ol.id) ??
                returningByKey.get(k) ??
                0;
            if (returningNow > 0) anyReturningInKit = true;
            const soldQty = Number(ol.quantity) || 0;
            const alreadyRet = alreadyReturnedFor(ol);
            const keptAfterQty = Math.max(0, round2(soldQty - alreadyRet - returningNow));
            return {
                productId: ol.productId,
                soldQty,
                keptAfterQty,
                taxRate: Number(ol.taxRate ?? 0) || 0,
                origBundleDiscountExcl: Number(ol.bundleDiscountAmt ?? 0) || 0,
            };
        });

        if (!anyReturningInKit) continue;

        const res = computeKitReturnClawBack({
            snapshot: kitSnap,
            linesAfterReturn,
            priorClawBackIncl: priorSummary.priorClawBackByKit[kitSnap.kitGroupId] ?? 0,
        });
        touchedResults.push(res);
    }

    const activeAdj = touchedResults.filter((r) => Math.abs(r.netAdjustmentIncl) >= 0.005);
    if (activeAdj.length === 0) {
        return { ...empty, results: touchedResults };
    }

    const clawbackAccount = await resolveSalesReturnLedger(db);
    if (!clawbackAccount) {
        throw new BundleGuardError("Sales Returns / Sales ledger is missing for bundle claw-back.", 500);
    }

    const charges: ChargeInput[] = activeAdj.map((r) => ({
        accountId: clawbackAccount.id,
        // SALE_RETURN body is DR (Sales Returns); negative charge CREDITS Sales Returns (deducts claw-back from refund),
        // positive charge DEBITS Sales Returns (restores prior claw-back to refund).
        amount: round2(-r.netAdjustmentExcl),
        taxAmount: round2(-r.netAdjustmentTax),
        description:
            r.netAdjustmentIncl > 0
                ? `Bundle discount claw-back: ${r.bundleName}${r.reason ? ` (${r.reason})` : ""}`
                : `Bundle claw-back restored: ${r.bundleName}`,
        chargeKind: BUNDLE_CLAWBACK_CHARGE_KIND,
        kitGroupId: r.kitGroupId,
    }));

    return {
        results: touchedResults,
        netClawBackIncl: round2(activeAdj.reduce((s, r) => s + r.netAdjustmentIncl, 0)),
        netClawBackExcl: round2(activeAdj.reduce((s, r) => s + r.netAdjustmentExcl, 0)),
        netClawBackTax: round2(activeAdj.reduce((s, r) => s + r.netAdjustmentTax, 0)),
        charges,
    };
}

/**
 * Office SALE_RETURN lines, with every bundle field taken from the original
 * sale line — never from the screen (the POS return does the same). Each line
 * keeps its sale's set tag and its share of the sale line's bundle discount
 * (split by quantity); the claw-back charges replace any the screen sent.
 * A return with no sale behind it carries no bundle fields at all.
 */
export async function resolveSaleReturnBundleLines<T extends BundleAwareInputLine>(
    db: Pick<Prisma.TransactionClient, "invBundle" | "voucherDetail" | "voucherInventoryLine" | "$queryRaw">,
    rawLines: readonly T[],
    refVoucherId: number | null | undefined,
    charges: readonly ChargeInput[],
    excludeReturnVoucherId?: number,
): Promise<{ lines: ResolvedBundleLinesResult<T>["lines"]; charges: ChargeInput[] }> {
    await assertProductsNotBundles(db, rawLines.map((l) => l.productId), "sale return lines");
    const plain = (l: T) => ({ ...l, kitGroupId: null, bundleId: null, bundleName: null, bundleDiscountAmt: 0 });
    const otherCharges = charges.filter((c) => c.chargeKind !== BUNDLE_CLAWBACK_CHARGE_KIND);

    const orig = refVoucherId == null ? null : await db.voucherDetail.findUnique({
        where: { id: refVoucherId },
        select: { id: true, universalVoucherId: true, bundleSnapshotJson: true },
    });
    if (!orig?.bundleSnapshotJson || orig.universalVoucherId == null) {
        return { lines: rawLines.map(plain), charges: otherCharges };
    }

    const origLines = await db.voucherInventoryLine.findMany({
        where: { universalVoucherId: orig.universalVoucherId },
        select: { productId: true, quantity: true, kitGroupId: true, bundleId: true, bundleName: true, bundleDiscountAmt: true },
    });
    const lines = rawLines.map((l) => {
        const same = origLines.filter((o) => o.productId === l.productId);
        // The screen's set tag only picks between two sale lines of the same item.
        const o = same.find((x) => x.kitGroupId != null && x.kitGroupId === l.kitGroupId)
            ?? (same.length === 1 ? same[0] : same.find((x) => x.kitGroupId == null));
        if (!o?.kitGroupId) return plain(l);
        const soldQty = Number(o.quantity) || 0;
        const qty = Math.min(Number(l.quantity) || 0, soldQty);
        const disc = Number(o.bundleDiscountAmt) || 0;
        return {
            ...l,
            kitGroupId: o.kitGroupId,
            bundleId: o.bundleId,
            bundleName: o.bundleName,
            bundleDiscountAmt: soldQty > 0 ? round2((disc * qty) / soldQty) : 0,
        };
    });

    const claw = await computeSaleReturnClawBacks(db, {
        originalId: orig.id,
        originalUniversalVoucherId: orig.universalVoucherId,
        originalBundleSnapshotJson: orig.bundleSnapshotJson,
        returningLines: lines.map((l) => ({ productId: l.productId, kitGroupId: l.kitGroupId, qty: l.quantity })),
        excludeReturnVoucherId,
    });
    return { lines, charges: [...otherCharges, ...claw.charges] };
}
