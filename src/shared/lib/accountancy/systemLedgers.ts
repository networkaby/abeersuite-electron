// System ledgers — the ledgers the app posts to on its own (sale, purchase,
// GST, round-off, shipping, discount, cash short/over).
//
// Each purpose has ONE system name, ending in `*` so staff can see at a glance
// that posting depends on it. Posting finds the ledger whose NAME or TAG equals
// that system name (case-insensitive). The tag lets any ledger serve a purpose
// whatever it is called — e.g. tag "Exp Freight Inward (Purchase Courier)" with
// "Freight Charges*". A tag is unique: one ledger per tag.
//
// There is NO fallback: a voucher that needs a missing system ledger is refused
// with `missingSystemLedgerMessage`, never folded into another ledger.
//
// Client-safe (no server imports) — the ledger screen uses it for the hint.

export const SYSTEM_LEDGER = {
    SALES:             "Sales A/c*",
    PURCHASE:          "Purchase A/c*",
    SALES_RETURNS:     "Sales Returns*",
    PURCHASE_RETURNS:  "Purchase Returns*",
    CGST:              "CGST*",
    SGST:              "SGST*",
    IGST:              "IGST*",
    ROUND_OFF:         "Round Off*",
    SHIPPING_INCOME:   "Shipping Income*",
    FREIGHT_INWARD:    "Freight Charges*",
    DISCOUNT_ALLOWED:  "Discount Allowed*",
    DISCOUNT_RECEIVED: "Discount Received*",
    CASH_SHORT:        "Cash Short*",
    CASH_OVER:         "Cash Over*",
} as const;

export type SystemLedgerKey = keyof typeof SYSTEM_LEDGER;
export type SystemLedgerName = (typeof SYSTEM_LEDGER)[SystemLedgerKey];

/** What each system ledger is for — shown in the missing-ledger message and the ledger screen hint. */
export const SYSTEM_LEDGER_PURPOSE: Record<SystemLedgerKey, string> = {
    SALES:             "sales",
    PURCHASE:          "purchases",
    SALES_RETURNS:     "sales returns",
    PURCHASE_RETURNS:  "purchase returns",
    CGST:              "CGST",
    SGST:              "SGST",
    IGST:              "IGST",
    ROUND_OFF:         "round off",
    SHIPPING_INCOME:   "shipping on sales",
    FREIGHT_INWARD:    "shipping on purchases",
    DISCOUNT_ALLOWED:  "discount given on sales",
    DISCOUNT_RECEIVED: "discount received on purchases",
    CASH_SHORT:        "cash short at shift close",
    CASH_OVER:         "cash over at shift close",
};

export const SYSTEM_LEDGER_NAMES: readonly SystemLedgerName[] = Object.values(SYSTEM_LEDGER);

const LOWER_NAMES = new Set(SYSTEM_LEDGER_NAMES.map((n) => n.toLowerCase()));

/** True when a ledger name or tag is one of the system names. */
export function isSystemLedgerName(name: string | null | undefined): boolean {
    return !!name && LOWER_NAMES.has(name.trim().toLowerCase());
}

/** The canonical spelling of a system name typed in any case; null when it is not one. */
export function canonicalSystemLedgerName(name: string | null | undefined): SystemLedgerName | null {
    if (!name) return null;
    const lower = name.trim().toLowerCase();
    return SYSTEM_LEDGER_NAMES.find((n) => n.toLowerCase() === lower) ?? null;
}

/** The toast text for a voucher that needs a system ledger nobody holds. */
export function missingSystemLedgerMessage(key: SystemLedgerKey): string {
    const name = SYSTEM_LEDGER[key];
    return `Ledger "${name}" is missing (needed for ${SYSTEM_LEDGER_PURPOSE[key]}). `
        + `Create a ledger named "${name}", or put "${name}" in the Tag of an existing ledger. Nothing was saved.`;
}

/** Drop the system `*` from a ledger name — for anything a party sees on paper. */
export function withoutSystemMark(name: string): string {
    return isSystemLedgerName(name) ? name.trim().replace(/\*$/, "") : name;
}
