// GL auto-posting for InvVoucher (SALE, PURCHASE).
// Builds a balanced JournalEntry from the voucher.
// NB: COGS / closing-stock is not posted per voucher — closing stock is computed
// live at report time via getClosingStockValue (matches Tally).
//
// Posting rules:
//   SALE   →  Dr <Party | Cash>    total
//             Cr Sales A/c*        subtotal − taxAmount   (gross goods)
//             Cr Shipping Income*  shippingAmt − shippingTaxAmt (net)
//             Cr <Tax ledgers>     taxAmount + charge GST + shippingTaxAmt (split CGST+SGST or IGST)
//             Dr/Cr Round Off      |roundOff|             (if non-zero)
//   PURCH  →  Dr Purchase A/c*     subtotal − taxAmount
//             Dr Freight Charges*  shippingAmt − shippingTaxAmt
//             Dr <Tax ledgers>     taxAmount + charge GST + shippingTaxAmt (split CGST+SGST or IGST)
//             Cr <Party | Cash>    total
//             Dr/Cr Round Off      |roundOff|             (if non-zero)
//
// Ledgers are SYSTEM ledgers found by name or tag (shared/lib/accountancy/
// systemLedgers.ts). A missing one refuses the voucher with a GlBuildError that
// names it — never folded into another ledger.
//
// GST routing (added 2026-05-23):
//   • Caller passes resolved `sellerStateCode` + `buyerStateCode` (place of
//     supply) on PostVoucherInput. We compute the split via computeGstSplit:
//       seller == buyer  → CGST + SGST (each = taxAmount / 2)
//       seller != buyer  → IGST (full taxAmount)
//   • Caller may also pass `placeOfSupply` directly (already-resolved 2-char
//     code); it short-circuits the resolution chain.
//   • Missing buyer state (legacy callers) falls back to seller state →
//     intra-state, matching pre-refactor behaviour.

import type { Prisma, PrismaClient, VoucherGlRole, PaymentMethod } from "@/generated/prisma/client";
import { formatUvNo } from "@/shared/lib/accountancy/uvNo";
import { SYSTEM_LEDGER, SYSTEM_LEDGER_NAMES, missingSystemLedgerMessage, type SystemLedgerKey } from "@/shared/lib/accountancy/systemLedgers";
import { glGapPaise, toNumber } from "./balance";
import { round2 } from "@/shared/lib/format/moneyInr";
import { computeGstSplit } from "@/shared/lib/gst/computeGstSplit";
import { readPartyName } from "@/shared/lib/accountancy/partySnapshot";

type Tx = Prisma.TransactionClient | PrismaClient;

type LedgerLite = {
    id: number;
    name: string;
    normalBalance: "DEBIT" | "CREDIT" | null;
    groupType: "ASSET" | "LIABILITY" | "INCOME" | "EXPENSE" | null;
};

type JeLine = {
    accountId:   number;
    type:        "DEBIT" | "CREDIT";
    amount:      number;
    description?: string;
    /// Phase 4 G4 — form-section tag (BODY/TAX/TENDER/…). `seq` is stamped by
    /// emission order just before return so the spine reconstructs the form.
    role?:       VoucherGlRole;
    seq?:        number;
    /// Phase 4 G4b — tender channel + ref (only on role=TENDER lines).
    method?:     PaymentMethod | null;
    reference?:  string | null;
};

/**
 * The system ledgers this voucher could need, in ONE statement: every ledger
 * whose NAME or TAG is a system name (`Sales A/c*`, `Freight Charges*` …, see
 * shared/lib/accountancy/systemLedgers.ts), keyed by that system name.
 *
 * A tag beats a name, so "Exp Freight Inward (Purchase Courier)" tagged
 * `Freight Charges*` wins over a stray ledger literally named so. Tags are
 * unique (DB index); among same-named ledgers the lowest id wins, every time.
 *
 * Raw SQL to keep the match case-insensitive. Deliberately NOT cached: a ledger
 * created or tagged a moment ago must be found on the very next save.
 */
async function loadLedgerMap(tx: Pick<Tx, "$queryRaw">): Promise<Map<string, LedgerLite>> {
    const wanted = SYSTEM_LEDGER_NAMES.map((n) => n.toLowerCase());
    const rows = await tx.$queryRaw<Array<{
        id: number; name: string; tag: string | null; normalBalance: string | null; groupType: string | null;
    }>>`
        SELECT a."id", a."name", a."tag",
               a."normalBalance"::text AS "normalBalance",
               g."type"::text          AS "groupType"
          FROM "Account" a
          LEFT JOIN "AccountGroup" g ON g."id" = a."groupId"
         WHERE a."personId" IS NULL
           AND a."companyId" IS NULL
           AND a."isActive" = true
           AND (LOWER(a."name") = ANY(${wanted}::text[]) OR LOWER(a."tag") = ANY(${wanted}::text[]))
         ORDER BY a."id" ASC
    `;
    const map = new Map<string, LedgerLite>();
    const byTag = new Set<string>();
    for (const r of rows) {
        const lite: LedgerLite = {
            id:            r.id,
            name:          r.name,
            normalBalance: r.normalBalance as LedgerLite["normalBalance"],
            groupType:     r.groupType as LedgerLite["groupType"],
        };
        const tagKey = r.tag?.toLowerCase();
        if (tagKey && wanted.includes(tagKey)) { map.set(tagKey, lite); byTag.add(tagKey); }
        const nameKey = r.name.toLowerCase();
        if (wanted.includes(nameKey) && !byTag.has(nameKey) && !map.has(nameKey)) map.set(nameKey, lite);
    }
    return map;
}

/** The system ledger for `key`, or a GlBuildError naming the ledger to create or tag. No fallback. */
function needLedger(ledgers: Map<string, LedgerLite>, key: SystemLedgerKey): LedgerLite {
    const hit = ledgers.get(SYSTEM_LEDGER[key].toLowerCase());
    if (!hit) throw new GlBuildError(missingSystemLedgerMessage(key));
    return hit;
}

/** The ledger a SALE_RETURN posts its body to (`Sales Returns*`), so a bundle
 *  claw-back lands where the return itself lands. Throws when it is missing. */
export async function resolveSalesReturnLedger(tx: Pick<Tx, "$queryRaw">): Promise<LedgerLite> {
    return needLedger(await loadLedgerMap(tx), "SALES_RETURNS");
}

export type PostVoucherInput = {
    voucherId: number;
    voucher: {
        id: number;
        type: string;
        /// The voucher's user-facing number. Null on a voucher that has not been
        /// numbered yet — the spine takes its number when it POSTS, so a draft
        /// being posted right now still has none at spec-build time.
        reference: string | null;
        date: Date;
        description: string;
        /// Frozen party snapshot — name used for JE descriptions (read via readPartyName).
        partyJson: Prisma.JsonValue | null;
        subtotal:    Prisma.Decimal | number;
        taxAmount:   Prisma.Decimal | number;
        shippingAmt: Prisma.Decimal | number;
        /// GST embedded in `shippingAmt` (which stays GROSS). When set, the
        /// shipping leg posts NET (shippingAmt − shippingTaxAmt) and this tax
        /// joins the CGST/SGST/IGST pool below — mirroring tax-bearing charge
        /// rows. Absent/0 = pre-existing behaviour (full gross to Shipping
        /// Income). POS sale is the only writer today.
        shippingTaxAmt?: Prisma.Decimal | number | null;
        roundOff:    Prisma.Decimal | number;
        totalAmount: Prisma.Decimal | number;
        /// Voucher-level overall discount (₹). Posts to "Discount Allowed"
        /// on sale-side (Dr) or "Discount Received" on purchase-side (Cr).
        /// Folds into the body ledger if the dedicated ledger isn't seeded.
        /// Per-line discount is already netted into line.amount and never
        /// reaches this helper as a separate field.
        discountAmt?: Prisma.Decimal | number | null;
        /// Seller's state code (place of business — branch.gstStateCode,
        /// falling back to org.gstStateCode). Drives the CGST/SGST vs IGST
        /// split. Optional for back-compat: when blank we treat the sale as
        /// intra-state (pre-refactor behaviour).
        sellerStateCode?: string | null;
        /// Buyer's state code (place of supply). Already resolved by the
        /// caller via resolveBuyerStateCode(party, sellerState, deliveryMode).
        /// Defaults to sellerStateCode → intra-state when blank.
        buyerStateCode?:  string | null;
        /// Multi-tender rows — when present, one JE leg per row replaces the
        /// legacy single `paymentAccount` + `amountReceived` shape. Direction
        /// is the voucher type's counter side (Dr on sale, Cr on purchase).
        /// The customer-AR portion is just another tender row whose
        /// `accountId` points at the party's ledger account; no implicit
        /// "remainder" math here — the caller computes it.
        tenders?: Array<{
            accountId: number;
            amount:    Prisma.Decimal | number;
            /// G4b — channel label + txn ref carried onto the role=TENDER GL line.
            method?:    PaymentMethod | null;
            reference?: string | null;
            account?: {
                normalBalance: "DEBIT" | "CREDIT" | null;
                group: { type: "ASSET" | "LIABILITY" | "INCOME" | "EXPENSE" | null } | null;
            } | null;
        }>;
        /// Additional GL legs (the "+ Add Account" rows below the items
        /// table). One JE leg per row. Direction = body's direction
        /// (Cr on sale, Dr on purchase) when amount > 0; opposite when
        /// amount < 0. Line amount is always |amount|. Contributes to
        /// totalAmount via calcVoucherTotals(chargesNet = Σ amount).
        charges?: Array<{
            accountId:   number;
            amount:      Prisma.Decimal | number;
            description?: string | null;
            /// Optional GST carried by this charge (a POS-service row): `amount`
            /// is the NET income and this tax joins the voucher's tax legs
            /// (CGST/SGST/IGST split). The charge's gross (net + tax) must be
            /// included in totalAmount by the caller for the JE to balance.
            /// Absent/0 = a plain untaxed charge — behaviour unchanged.
            taxAmount?:  Prisma.Decimal | number | null;
            account?: {
                normalBalance: "DEBIT" | "CREDIT" | null;
                group: { type: "ASSET" | "LIABILITY" | "INCOME" | "EXPENSE" | null } | null;
            } | null;
        }>;
    };
    userId: number;
};

/**
 * The invariant that keeps a trading voucher's money side equal to its goods
 * side: the payment rows must add up to the voucher total. The party's own
 * unpaid part is a payment row too (the AR / AP tender), so a credit sale is
 * covered by this as much as a cash one.
 *
 * Returns the complaint to show the user, or null when the voucher is sound.
 *
 * This lived inline in POST /api/inventory/vouchers and NOWHERE ELSE, which is
 * how POS-26-27-0039 came to exist: an edit changed the lines and the total,
 * kept the old payment rows, and no one checked. The GL builder noticed and its
 * objection was thrown away (see `GlSkipReason`). One copy, called by every
 * route that writes a voucher, is the reason that cannot happen twice.
 *
 * A voucher with no payment rows at all is left to the GL builder to judge —
 * some types legitimately have none, and it knows which.
 */
export function tenderCoverageComplaint(
    tenders: { amount: number | string }[],
    totalAmount: number,
): string | null {
    if (tenders.length === 0) return null;
    if (tenderGapPaise(tenders, totalAmount) === 0) return null;
    const sum = tenders.reduce((s, t) => s + Number(t.amount), 0);
    return `The payment rows come to ₹${sum.toFixed(2)} but the voucher total is ₹${totalAmount.toFixed(2)}. `
        + "Adjust them so they add up — the unpaid part goes on the party's own account.";
}

/** Payment rows minus voucher total, in whole paise. */
function tenderGapPaise(tenders: { amount: number | string }[], totalAmount: number): number {
    const paid = tenders.reduce((s, t) => s + Math.round(round2(Number(t.amount)) * 100), 0);
    return paid - Math.round(round2(totalAmount) * 100);
}

/**
 * The server re-derives a voucher's total from its lines; the form priced the
 * payment rows with its own arithmetic, and the two can land one paisa apart.
 * SV-930802-26 was saved as total ₹1,600.01 against ₹1,600.00 paid, and its
 * ledger entry came out a paisa out of level.
 *
 * That paisa is rounding, and rounding has a home: the voucher's Round Off.
 * Returns the amount (−0.01, 0 or +0.01) to add to BOTH `roundOff` and
 * `totalAmount` before saving, so the invoice total equals what was paid and
 * the GL builder finds a voucher that levels. A wider gap returns 0 and is left
 * for `tenderCoverageComplaint` to refuse — that is a real mismatch.
 */
export function tenderPaisaDrift(
    tenders: { amount: number | string }[],
    totalAmount: number,
): number {
    if (tenders.length === 0) return 0;
    const gap = tenderGapPaise(tenders, totalAmount);
    return Math.abs(gap) === 1 ? gap / 100 : 0;
}

/** A refusal the caller should show to the user as-is — not a server fault.
 *  Raised when a voucher that must carry a ledger entry cannot be given one. */
export class GlBuildError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "GlBuildError";
    }
}

/** Why a build produced no GL lines. "none" — this voucher has no ledger entry
 *  to make and never had one (a type that does not post, a zero-value voucher);
 *  carrying on is correct. "refused" — it SHOULD have posted and could not, so
 *  carrying on would leave a voucher whose invoice and ledger disagree. */
export type GlSkipReason = "none" | "refused";

type BuiltGl =
    | { skip: true;  reason: GlSkipReason; notes: string[] }
    | { skip: false; lines: JeLine[]; notes: string[]; ledgers: LedgerLite[] };

/**
 * Build the balanced GL lines for an inventory trading voucher (SALE / PURCHASE
 * / SALE_RETURN / PURCHASE_RETURN). No JE / balance writes — returns `lines`,
 * diagnostic `notes`, and the resolved `ledgers` (so the caller can apply the
 * balance deltas). `skip:true` means no GL post (wrong type / zero total / no
 * body ledger / no tenders / unbalanced). Shared by `postInvVoucherToGl` (which
 * writes the JE itself) and the engine mapper `saleToSpec` (feeds `enginePost`)
 * so both produce byte-identical lines.
 */
export async function buildInvVoucherGlLines(
    tx: Tx,
    voucher: PostVoucherInput["voucher"],
): Promise<BuiltGl> {
    const notes: string[] = [];
    // Party name for JE descriptions comes from the frozen snapshot (partyJson).
    const partyName = readPartyName(voucher.partyJson);

    // Four GL-posting kinds, in two direction-shapes:
    //   "sale shape"     — counter (party/cash) Dr, body Cr, tax Cr
    //                      → SALE (body=Sales, tax=Output GST)
    //                      → PURCHASE_RETURN (body=Purchase Returns, tax=Input GST reversal)
    //   "purchase shape" — counter (party/cash) Cr, body Dr, tax Dr
    //                      → PURCHASE (body=Purchase, tax=Input GST)
    //                      → SALE_RETURN (body=Sales Returns, tax=Output GST reversal)
    // POS shares the sale shape (counter Dr / body Cr) — same GST split,
    // same body/tax resolution, and (since Layer 7g) the same tender
    // shape — every Dr leg is an explicit tender row on the InvVoucher.
    // ONLINE_INVOICE is the online-channel fulfilment sale — identical sale shape.
    const isPositiveSale     = voucher.type === "SALE" || voucher.type === "POS" || voucher.type === "ONLINE_INVOICE";
    const isPositivePurchase = voucher.type === "PURCHASE";
    const isSaleReturn       = voucher.type === "SALE_RETURN";
    const isPurchaseReturn   = voucher.type === "PURCHASE_RETURN";
    if (!isPositiveSale && !isPositivePurchase && !isSaleReturn && !isPurchaseReturn) {
        return { skip: true, reason: "none", notes: ["voucher type does not post to GL"] };
    }
    // `isSale` (legacy name) reused below as a shorthand for the "sale shape"
    // direction — counter Dr, body Cr. SALE and PURCHASE_RETURN both share it.
    const isSale     = isPositiveSale || isPurchaseReturn;
    // `isDebtorParty` drives the no-party-linked fallback chain: SALE +
    // SALE_RETURN go against Sundry Debtors; PURCHASE + PURCHASE_RETURN
    // against Sundry Creditors.
    const isDebtorParty = isPositiveSale || isSaleReturn;

    const subtotal     = toNumber(voucher.subtotal);
    const taxAmount    = toNumber(voucher.taxAmount);
    const shippingAmt  = toNumber(voucher.shippingAmt);
    // GST inside the (gross) shipping amount — clamped so a bad caller can
    // never push the shipping net negative. 0 for every non-POS caller.
    const shippingTax  = Math.min(Math.max(0, toNumber(voucher.shippingTaxAmt ?? 0)), shippingAmt);
    // What Shipping Income actually earns (the tax was never income).
    const shippingNet  = shippingAmt - shippingTax;
    const discountAmt  = Math.max(0, toNumber(voucher.discountAmt ?? 0));
    const roundOff     = toNumber(voucher.roundOff);
    const totalAmount  = toNumber(voucher.totalAmount);
    // `voucher.subtotal` from calcVoucherTotals is tax-INCLUSIVE (sum of
    // line.amount, where line.amount = taxable + line tax). Pure goods =
    // subtotal − taxAmount. Shipping and voucher-level discount used to
    // be folded into the body (Sales/Purchase) credit/debit; since
    // 2026-05-24 they're posted as their own GL legs — see Shipping Income
    // / Discount Allowed / Discount Received resolution below.
    const goodsAmount  = subtotal - taxAmount;

    if (totalAmount <= 0) {
        return { skip: true, reason: "none", notes: ["voucher total is zero — skipping GL post"] };
    }

    // ── Resolve ledgers ────────────────────────────────────────────────
    // Every named ledger this voucher could need, in one statement — see
    // loadLedgerMap. All the picks below are then pure map lookups.
    const ledgers = await loadLedgerMap(tx);
    // Body ledger — Sales / Purchase / Sales Returns / Purchase Returns per kind.
    // No fallback: a missing system ledger refuses the voucher (needLedger).
    const bodyLedger = needLedger(ledgers,
        isPositiveSale ? "SALES" : isPositivePurchase ? "PURCHASE" : isSaleReturn ? "SALES_RETURNS" : "PURCHASE_RETURNS");

    // Counter side comes entirely from `voucher.tenders[]` — one Dr leg
    // per tender on a sale-shape voucher, one Cr leg on a purchase shape.
    // The customer-AR portion is just another tender row whose accountId
    // points at the party's ledger. Every Dr/Cr counter line is backed
    // by an explicit InvVoucherTender row — no implicit math, no
    // partyType+partyId resolution fallback.
    const tenderRows = (voucher.tenders ?? []).filter((t) => toNumber(t.amount) > 0.005);
    if (tenderRows.length === 0) {
        return { skip: true, reason: "refused", notes: [
            ...notes,
            `no tender rows on voucher ${voucher.reference ?? formatUvNo(voucher.id)} — caller must supply at least one`,
        ] };
    }

    // Tax leg — split into CGST + SGST (intra-state) or IGST (inter-state)
    // based on the caller-supplied state codes. Output ledgers for sale-side
    // (SALE + SALE_RETURN), Input ledgers for purchase-side. Returns reverse
    // the direction via bodyType below.
    const isOutputTax = isPositiveSale || isSaleReturn;
    const sellerStateCode = (voucher.sellerStateCode ?? "").trim();
    // Default buyer = seller → intra-state (matches pre-refactor behaviour
    // for old callers that don't pass a buyer state yet).
    const buyerStateCode  = (voucher.buyerStateCode  ?? sellerStateCode).trim();

    type TaxLeg = { ledger: LedgerLite; amount: number; label: string; sign: 1 | -1 };
    const taxLegs: TaxLeg[] = [];

    // GST carried by charge rows (POS services carry positive GST; SALE_RETURN
    // bundle claw-back adjustments carry signed GST to keep net Output GST accurate).
    const chargesTax = (voucher.charges ?? []).reduce(
        (s, ch) => s + toNumber(ch.taxAmount ?? 0), 0,
    );
    // Shipping GST rides the same pool (shipping leg posts NET, like a
    // tax-bearing charge). 0 whenever shippingTaxAmt isn't set.
    const totalTax = taxAmount + chargesTax + shippingTax;
    const taxSign: 1 | -1 = totalTax >= 0 ? 1 : -1;

    if (Math.abs(totalTax) >= 0.005) {
        const split = computeGstSplit({
            taxAmount: Math.abs(totalTax),
            sellerStateCode,
            buyerStateCode,
        });

        if (split.kind === "INTRA") {
            if (split.cgst > 0) taxLegs.push({ ledger: needLedger(ledgers, "CGST"), amount: split.cgst, label: `${isOutputTax ? "Output" : "Input"} CGST`, sign: taxSign });
            if (split.sgst > 0) taxLegs.push({ ledger: needLedger(ledgers, "SGST"), amount: split.sgst, label: `${isOutputTax ? "Output" : "Input"} SGST`, sign: taxSign });
        } else {
            taxLegs.push({ ledger: needLedger(ledgers, "IGST"), amount: split.igst, label: `${isOutputTax ? "Output" : "Input"} IGST`, sign: taxSign });
        }
    }

    // Round-off / shipping / bill-discount legs — each needs its system ledger
    // only when the voucher carries the amount. No folding into the body.
    let roundOffLedger: LedgerLite | null = Math.abs(roundOff) >= 0.005 ? needLedger(ledgers, "ROUND_OFF") : null;
    // Outward shipping on a sale → Shipping Income*; inward freight on a purchase → Freight Charges*.
    const shippingLedger: LedgerLite | null = shippingAmt > 0.005
        ? needLedger(ledgers, isDebtorParty ? "SHIPPING_INCOME" : "FREIGHT_INWARD") : null;
    // Discount given on a sale → Discount Allowed* (Dr); received on a purchase → Discount Received* (Cr).
    const discountLedger: LedgerLite | null = discountAmt > 0.005
        ? needLedger(ledgers, isDebtorParty ? "DISCOUNT_ALLOWED" : "DISCOUNT_RECEIVED") : null;

    // ── Build balanced JE lines ──────────────────────────────────────────
    // For a SALE: counter side debits the party; body side credits sales/tax/round-off.
    // For a PURCHASE: counter side credits the party; body side debits purchase/tax/round-off.
    const counterType: "DEBIT" | "CREDIT" = isSale ? "DEBIT" : "CREDIT";
    const bodyType:    "DEBIT" | "CREDIT" = isSale ? "CREDIT" : "DEBIT";

    // Body = goods only. Tax, shipping, discount and round-off each have their
    // own system ledger (required above), never folded into the body.
    const bodyAmount = goodsAmount;
    const rndLineAmt = roundOff;

    // ── Counter side: one JE leg per tender row ─────────────────────────
    // Required since Layer 7g — every Dr (sale) / Cr (purchase) leg is
    // backed by an explicit InvVoucherTender row. The empty-tender guard
    // at the top of the function already rejected the no-tender case.
    const lines: JeLine[] = [];
    const extraLedgers: LedgerLite[] = [];

    for (const t of tenderRows) {
        const amt = toNumber(t.amount);
        lines.push({
            accountId:   t.accountId,
            type:        counterType,
            amount:      amt,
            description: partyName ?? voucher.description,
            role:        "TENDER",
            method:      t.method ?? null,
            reference:   t.reference ?? null,
        });
        if (t.account) {
            extraLedgers.push({
                id:            t.accountId,
                name:          "", // resolved below if needed for balance delta
                normalBalance: t.account.normalBalance,
                groupType:     t.account.group?.type ?? null,
            });
        }
    }
    if (bodyAmount !== 0) {
        lines.push({
            accountId:   bodyLedger.id,
            type:        bodyType,
            amount:      bodyAmount,
            description: voucher.description,
            role:        "BODY",
        });
    }
    for (const leg of taxLegs) {
        lines.push({
            accountId:   leg.ledger.id,
            type:        leg.sign > 0 ? bodyType : counterType,
            amount:      leg.amount,
            description: leg.label,
            role:        "TAX",
        });
    }
    if (shippingLedger && shippingNet > 0) {
        // Same direction as body — credits Shipping Income on sale,
        // debits Freight Charges on purchase. Returns flip via bodyType.
        // NET of shippingTax — the GST share posts on the tax legs above.
        lines.push({
            accountId:   shippingLedger.id,
            type:        bodyType,
            amount:      shippingNet,
            description: shippingLedger.name,
            role:        "SHIPPING",
        });
    }
    if (discountLedger && discountAmt > 0) {
        // Opposite direction to body — debits Discount Allowed on sale
        // (it's an expense that offsets revenue), credits Discount
        // Received on purchase. Returns flip via counterType.
        lines.push({
            accountId:   discountLedger.id,
            type:        counterType,
            amount:      discountAmt,
            description: discountLedger.name,
            role:        "DISCOUNT",
        });
    }
    if (roundOffLedger && rndLineAmt !== 0) {
        // Positive roundOff → income (Cr) on sale, expense (Dr) on purchase. Negative → mirror.
        const positiveSide = isSale ? "CREDIT" : "DEBIT";
        const negativeSide = isSale ? "DEBIT"  : "CREDIT";
        lines.push({
            accountId:   roundOffLedger.id,
            type:        rndLineAmt > 0 ? positiveSide : negativeSide,
            amount:      Math.abs(rndLineAmt),
            description: "Round Off",
            role:        "ROUNDOFF",
        });
    }

    // ── Additional charge legs (the "+ Add Account" rows below items) ──
    // Each charge row posts one JE leg. Direction = body's direction
    // (Cr on sale, Dr on purchase) when amount > 0; opposite direction
    // when amount < 0. Line amount is always |amount|. These are
    // independent of shipping/discount/round-off — they extend the JE
    // with whatever the operator chose (Packing Income, Service Charges,
    // Insurance, …).
    for (const ch of voucher.charges ?? []) {
        const raw = toNumber(ch.amount);
        if (Math.abs(raw) < 0.005) continue;
        const dir: "DEBIT" | "CREDIT" = raw > 0 ? bodyType : counterType;
        lines.push({
            accountId:   ch.accountId,
            type:        dir,
            amount:      Math.abs(raw),
            description: ch.description ?? undefined,
            role:        "CHARGE",
        });
        if (ch.account) {
            extraLedgers.push({
                id:            ch.accountId,
                name:          "",
                normalBalance: ch.account.normalBalance,
                groupType:     ch.account.group?.type ?? null,
            });
        }
    }

    // ── Balance, to the paisa ─────────────────────────────────────────────
    // Each leg is stored at 2dp, so judge it at 2dp. The tax split and the
    // goods figure are rounded on their own, and together they can come to a
    // paisa over or under what was actually paid (SV-930802-26: ₹1,600 paid,
    // legs of ₹1,600.01). That paisa goes to Round Off — the ledger this is
    // exactly what for — instead of being written unbalanced. Anything wider
    // is a real mismatch and the voucher is refused.
    for (const l of lines) l.amount = round2(l.amount);
    let gap = glGapPaise(lines);   // Dr − Cr
    if (Math.abs(gap) === 1) {
        const side: "DEBIT" | "CREDIT" = gap > 0 ? "CREDIT" : "DEBIT";
        roundOffLedger ??= needLedger(ledgers, "ROUND_OFF");
        const target = lines.find((l) => l.role === "ROUNDOFF");
        if (target) {
            // Signed on `side`, so a round-off already running the other way shrinks.
            const signed = round2((target.type === side ? target.amount : -target.amount) + 0.01);
            target.type   = signed >= 0 ? side : (side === "DEBIT" ? "CREDIT" : "DEBIT");
            target.amount = Math.abs(signed);
        } else {
            lines.push({
                accountId:   roundOffLedger.id,
                type:        side,
                amount:      0.01,
                description: "Round Off",
                role:        "ROUNDOFF",
            });
        }
        const kept = lines.filter((l) => l.amount !== 0);
        lines.length = 0;
        lines.push(...kept);
        gap = glGapPaise(lines);
    }
    if (gap !== 0) {
        const debSum  = lines.filter((l) => l.type === "DEBIT").reduce((s, l) => s + l.amount, 0);
        const credSum = lines.filter((l) => l.type === "CREDIT").reduce((s, l) => s + l.amount, 0);
        return { skip: true, reason: "refused", notes: [
            ...notes,
            `the payment rows come to ₹${debSum.toFixed(2)} but the voucher comes to ₹${credSum.toFixed(2)}`,
        ] };
    }

    // G4: stamp each leg's ordinal position so the spine reconstructs the form
    // (role = section, seq = order within the document).
    lines.forEach((l, i) => { l.seq = i; });

    return { skip: false, lines, notes, ledgers: [
        bodyLedger, roundOffLedger, shippingLedger, discountLedger,
        ...extraLedgers, ...taxLegs.map((leg) => leg.ledger),
    ].filter((x): x is LedgerLite => x != null) };
}

// `postInvVoucherToGl` (the legacy GL bridge) was deleted 2026-06-26 — all
// callers now build the spec via `saleToSpec` (which reuses `buildInvVoucherGlLines`
// above) and write through the engine's `enginePost`. The line-building lives on
// here; the JE-write + balance-delta half moved to `engineGlArm`.
