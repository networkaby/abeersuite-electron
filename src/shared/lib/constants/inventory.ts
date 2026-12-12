/**
 * Stock-movement tuning — how the Reorder screen and BI → FSN judge a product.
 *
 * Code-owned behavioural constants, deliberately NOT DB settings: they define how
 * the engines reason, not per-shop config. Change the numbers here to retune.
 */

/**
 * The Reorder promotion ladder: organic sale days within the slow-band window
 * needed to climb (see `inventory/lib/movementClass.ts`). Falling needs no
 * ladder — recency alone demotes.
 */
export const REORDER_LADDER = {
    /** ≥ this many organic sale days → promote to SLOW (amber checkpoint). */
    toSlowDays: 2,
    /** ≥ this many organic sale days → promote to REGULAR (buy math resumes). */
    toRegularDays: 4,
} as const;

/** Widest history the Reorder classifier reads — beyond this everything is DEAD anyway. */
export const REORDER_HISTORY_DAYS = 365;

/** BI → FSN: qty turnover (out ÷ avg stock) at or above this = Fast mover. */
export const FAST_MIN_TURNOVER = 3;

/** Most shop photos the phone app lets one product hold. The office gallery has no
 *  cap; this stops a phone "pick many" from sending a hundred over mobile data. */
export const MAX_PRODUCT_PHOTOS = 12;

/** Photo cleanup (Settings → E-Commerce): an unused Cloudinary photo is deleted only
 *  once it is this old — room for a photo still being saved, and for undoing a
 *  Remove tapped by mistake (the link can be put back while the file exists). */
export const PHOTO_CLEANUP_MIN_AGE_DAYS = 30;

/** POS R-off: the most a hand-typed round-off may move a new bill, either way (₹).
 *  Bigger cuts must go through a discount, which stops at each line's lowest price
 *  (priceFloor.ts); a free-typed −200 R-off would skip that wall. Owner 2026-11-04. */
export const POS_MAX_ROUND_OFF = 1;

/** Stock cost methods — mirrors prisma `enum CostMethod`. WEIGHTED_AVG, SIMPLE_AVG
 *  and MONTHLY_AVG were retired 2026-12-12 (owner): FIFO is the company default,
 *  Last Inward the per-product alternative. Every dropdown and zod schema reads
 *  this list, so a screen can never offer a method the database refuses. */
export const COST_METHODS = ["FIFO", "LAST_INWARD"] as const;
export type CostMethodValue = (typeof COST_METHODS)[number];
export const DEFAULT_COST_METHOD: CostMethodValue = "FIFO";
export const COST_METHOD_LABELS: Record<CostMethodValue, string> = {
    FIFO:        "FIFO",
    LAST_INWARD: "Last Inward",
};

/** Inward voucher types that are NOT a cost lot — goods coming back from a
 *  customer carry the selling rate, not what we paid (owner 2026-12-12). */
export const NON_COST_INWARD_TYPES = ["SALE_RETURN"] as const;
