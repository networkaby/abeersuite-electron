import { z } from "zod";

/** Allowed CostMethod values — mirrors prisma enum CostMethod. */
export const costMethodEnum = z.enum([
    "WEIGHTED_AVG",
    "SIMPLE_AVG",
    "FIFO",
    "LAST_INWARD",
    "MONTHLY_AVG",
]);

// ── Attribute-filter spec ─────────────────────────────────────────────────
// A strategy can gate matches on InvProduct.attrsJson values. Shape:
//   { "<attrKey>": { op: "eq", value: "Black" } }
//   { "<attrKey>": { op: "in", value: ["Black", "White"] } }
//   { "<attrKey>": { op: "gte", value: 100 } }
//   { "<attrKey>": { op: "lte", value: 500 } }
//   { "<attrKey>": { op: "between", value: [100, 500] } }
//
// Multiple keys AND together. Missing keys on the product fail the match
// (the attribute filter is an explicit positive assertion).
export const attrFilterOpEnum = z.enum(["eq", "in", "gte", "lte", "between"]);

const attrFilterValueSchema = z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.array(z.union([z.string(), z.number()])),
]);

export const attrFilterEntrySchema = z.object({
    op:    attrFilterOpEnum,
    value: attrFilterValueSchema,
});

export const attrFiltersSchema = z.record(z.string(), attrFilterEntrySchema);

export type AttrFilterEntry = z.infer<typeof attrFilterEntrySchema>;
export type AttrFilters     = z.infer<typeof attrFiltersSchema>;

// NOTE: the legacy PricingStrategy create/update schemas were removed when the
// PricingStrategy engine was dropped in favour of the additive StrategyPoint
// model (see `strategyPointsSaveSchema` below + `additiveMargin.ts`).

// Per-product pricing fields editable from the Needs Attention / Update & Print
// Labels pages. All optional — callers patch only the columns they're touching.
//
// `openingRatePaise` is the Tally-style opening unit cost (excl-GST). It
// writes to InvProduct.openingRate (Decimal rupees) and is picked up by the
// cost resolver as the synthetic first lot. PR 3 dropped the costPaise
// cache, so there's no separate cache field to mirror anymore.
/** InvProduct.marginPercent is Decimal(6,2): every margin is kept inside these. */
export const MARGIN_PCT_MIN = -99.99;
export const MARGIN_PCT_MAX = 9999.99;
/** Clamp a margin % to what the column holds (a near-zero cost gives huge margins). */
export const clampMarginPct = (pct: number) => Math.min(MARGIN_PCT_MAX, Math.max(MARGIN_PCT_MIN, pct));
const marginPctSchema = z
    .number()
    .gte(-100, "Margin cannot be below -100%")
    .transform(clampMarginPct);

export const pricingItemUpdateSchema = z
    .object({
        /** Per-item cost method. null = inherit from matched strategy. */
        costMethod:       costMethodEnum.nullable().optional(),
        marginPercent:    marginPctSchema.nullable().optional(),
        mrpPaise:         z.number().int().min(0).nullable().optional(),
        /** Hand-typed barcode price (saved, MRP-capped). null = save the AUTO barcode from the effective sale price instead. */
        barcodeManualPaise: z.number().int().min(1).nullable().optional(),
        openingRatePaise: z.number().int().min(0).nullable().optional(),
    });

export type PricingItemUpdateInput = z.infer<typeof pricingItemUpdateSchema>;

// ── Sticky Sale Price (Update & Print Labels "Freeze sale price") ───────────
// Bulk-freeze: each row carries which voice sells + (for SAVED) the frozen
// price in paise and the decided after-tax profit. SAVED writes savedSalePricePaise
// (MRP-capped server-side) + stamps salePriceFrozenAt; STRATEGY/COMPUTED clear
// the frozen fields so POS/storefront fall back to the live engine.
export const effectiveSalePriceSourceEnum = z.enum(["STRATEGY", "COMPUTED", "SAVED"]);
export const salePriceSaveSchema = z.object({
    items: z
        .array(
            z.object({
                id:                       z.number().int().positive(),
                effectiveSalePriceSource: effectiveSalePriceSourceEnum,
                savedSalePricePaise:      z.number().int().min(0).nullable(),
                /** Sent only when edited on the screen (Computed box / MRP box); absent = leave as is. */
                marginPercent:            marginPctSchema.nullable().optional(),
                mrpPaise:                 z.number().int().min(0).nullable().optional(),
                /** Typed barcode ₹·100, saved as manual. Absent = leave the barcode alone. */
                barcodeManualPaise:       z.number().int().min(1).optional(),
                /** Fixed Price "until next purchase". Absent = leave as is; only honoured while SAVED sells. */
                tempUntilPurchase:        z.boolean().optional(),
                /** Clock switched off on a saved temporary price: restore the original choice + Fixed Price now. */
                tempCancel:               z.boolean().optional(),
            }),
        )
        .min(1)
        .max(2000),
});

export type SalePriceSaveInput = z.infer<typeof salePriceSaveSchema>;

// ── Strategy points (additive-margin model) ───────────────────────────────
// The single org-wide points configuration. GET and PUT share this grouped
// shape: `base` is the baseline; `brand`/`category`/`group` map a master id
// (string) → points; `product` maps a product id (string) → points (a per-SKU
// additive override); the *_band maps key on a band key. Points may be negative
// (a value can pull margin down) and are stored as Decimal(8,2). Zero points
// are dropped server-side (a missing entry means 0).
const pointsMap = z.record(z.string().max(64), z.number().gte(-100_000).lte(100_000));

export const strategyPointsSaveSchema = z.object({
    base:      z.number().gte(-100_000).lte(100_000).default(0),
    brand:     pointsMap.default({}),
    category:  pointsMap.default({}),
    group:     pointsMap.default({}),
    product:   pointsMap.default({}),
    stockBand: pointsMap.default({}),
    ageBand:   pointsMap.default({}),
    moveBand:  pointsMap.default({}),
});

export type StrategyPointsSaveInput = z.infer<typeof strategyPointsSaveSchema>;
/** The grouped shape returned by GET /api/pricing-strategy/points. */
export type StrategyPoints = StrategyPointsSaveInput;
