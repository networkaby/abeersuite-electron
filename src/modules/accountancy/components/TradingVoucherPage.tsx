"use client";

/**
 * Full-page Sale Voucher — fresh implementation at /sale that matches the
 * reference Indian-SMB layout (Vyapar / Marg style):
 *
 *   ┌──────────────────────────────────────────────────────────────────┐
 *   │ Sale Voucher  [CASH | CREDIT]                              [X]   │
 *   ├──────────────────────────────────────────────────────────────────┤
 *   │ Party search          Phone display     Invoice # SV-2026-…      │
 *   │ Narration                                Invoice Date  …         │
 *   │                                          Payment Terms  …(CRED)  │
 *   │                                          Due Date       …(CRED)  │
 *   ├──────────────────────────────────────────────────────────────────┤
 *   │ # ITEM     MRP QTY FREE UNIT PRICE DISC %/₹ TAX %/₹ AMOUNT       │
 *   │ ─────────────────────────────────────────────────────────────────│
 *   │ + Add Item                                                       │
 *   ├──────────────────────────────────────────────────────────────────┤
 *   │ Add Description    Add Image    Add Document │  Subtotal         │
 *   │ Payment Type [Cash ▾]                        │  Discount         │
 *   │                                              │  Shipping         │
 *   │                                              │  Round Off Total  │
 *   │                                              │  Received Balance │
 *   ├──────────────────────────────────────────────────────────────────┤
 *   │            Cancel  Show Profit  Save Draft  Save & Print  Save   │
 *   └──────────────────────────────────────────────────────────────────┘
 *
 * Reuses calc + payload machinery from TradingVoucherFullScreenForm but
 * dropped the Dialog wrapper, picked a wider table grid, and split the
 * header into label-value rows on the right to match the reference.
 */
/* dont use number input type use text input type and validate to allow only numbers */

import { Fragment, useState, useCallback, useRef, useEffect, Suspense, useEffectEvent, useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useCanOpenPage } from "@/shared/hooks/useCanOpenPage";
import { NO_ACCESS_HOME } from "@/shared/lib/auth/pageAccess";
import axios from "axios";
import { loadProductCatalog } from "@/shared/hooks/useProductCatalog";
import {
    buildVoucherBundleSnapshotKit,
    bundleDefinitionFromCatalog,
    computeKitReturnClawBack,
    evaluateBundleRuleForLines,
    round2 as round2Bundle,
    type ProductBundleMeta,
    type ReturnClawBackResult,
    type VoucherBundleSnapshotDoc,
    type VoucherBundleSnapshotKit,
} from "@/modules/inventory/lib/bundles";
import { useRealtimeTopics } from "@/shared/hooks/useRealtimeTopics";
import { getOrgDefaults } from "@/shared/lib/orgDefaults";
import { useActiveBranchStore } from "@/store/activeBranchStore";
import { toast } from "sonner";
import {
    Trash2, Plus, StickyNote, Settings2,
    Image as ImageIcon, FileText, ScanLine, Link2,
    CopyPlus, Wrench, Boxes,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { UnsavedChangesDialog } from "@/shared/components/UnsavedChangesDialog";
import { Input } from "@/components/ui/input";
import { TallyDateInput } from "@/shared/components/TallyDateInput";
import { useFormKeyboardNav } from "@/shared/hooks/useFormKeyboardNav";
import {
    DropdownMenu, DropdownMenuTrigger, DropdownMenuContent,
    DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuCheckboxItem,
} from "@/components/ui/dropdown-menu";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Checkbox } from "@/components/ui/checkbox";
import { InvProductCombobox, type SelectedProduct } from "@/modules/inventory/components/InvProductCombobox";
import {
    PartySearchAndCreate,
    type PartySearchAndCreateHandle,
    type PickedParty,
} from "@/shared/components/PartySearchAndCreate";
import { GlAccountCombobox, type GlAccount } from "@/modules/accountancy/components/GlAccountCombobox";
import { consumeDuplicate } from "@/modules/accountancy/lib/duplicate";
import { consumePreloadParty } from "@/store/activePartyStore";
import { ParentVoucherPicker } from "@/modules/inventory/components/ParentVoucherPicker";
import { Switch } from "@/components/ui/switch";
import { isMoneyGroupName } from "@/modules/accountancy/lib/moneyAccount";
import { extractApiError, creditLimitDetailOf } from "@/shared/lib/api";
import { parseDecimalInput, round2, todayIso, gridRowClass } from "@/shared/lib/format";
import { useActiveRow } from "@/shared/hooks/useActiveRow";
import { useEscape } from "@/shared/hooks/useEscape";
import { useFormChanges } from "@/shared/hooks/useFormChanges";
import { cleanLineNote, readLineText } from "@/shared/lib/print/lineDescription";
import { fmt, formatInrLoose } from "@/shared/lib/format/moneyInr";
import { LifecycleActions } from "@/modules/accountancy/components/LifecycleActions";
import { BillLinkDialog } from "@/modules/accountancy/components/BillLinkDialog";
import { VoucherTopBar } from "@/modules/accountancy/components/VoucherTopBar";
import { VoucherActionBar } from "@/modules/accountancy/components/VoucherActionBar";
import { printAfterSaveDefault, thermalDefault } from "@/shared/lib/print/voucherTemplateDefaults";
import { printVoucherAfterSave } from "@/shared/lib/print/silentThermalPrint";
import { useSession } from "next-auth/react";
import { hasPermissionWithScope } from "@/shared/lib/auth/permissionScope";
import { requiredVoucherPermission } from "@/shared/lib/auth/voucherMatrix";
import { PERMISSIONS } from "@/shared/lib/constants/permissions";
import CreditLimitDialog from "@/modules/customer/components/CreditLimitDialog";
import type { CreditLimitDetail } from "@/shared/lib/accountancy/checkCreditLimit";

// Per-kind config + pure line math — extracted to lib/tradingVoucherKinds.ts.
import {
    type LineState, type SelectedService, newLine, nextLineId, calcLine, numSigned,
    reprice, recomputeTradingBundleLines, serviceLine,
    withTaxFromRate, withDiscountPct, withDiscountAmt, withTaxAmount, withLineAmount,
    type TradingKind, PER_KIND,
} from "@/modules/accountancy/lib/tradingVoucherKinds";
import { SERVICE_VOUCHER_TYPES } from "@/shared/lib/accountancy/serviceCharges";
import {
    resolveShippingGstRate, shippingGrossFromNet, shippingRateFromSaved, SHIPPING_GST_RATES, chargeRowFromTyped,
} from "@/modules/inventory/lib/voucherMath";
import { useValueChange } from "@/shared/hooks/useValueChange";
import { useLocalState, readLocalState } from "@/shared/hooks/useSessionState";
import { pickDefaultTenderAccount } from "@/modules/accountancy/lib/defaultTenderAccount";

// Re-export so existing importers of the page keep working.
export type { TradingKind } from "@/modules/accountancy/lib/tradingVoucherKinds";

const BUNDLE_ELIGIBLE_KINDS = new Set<TradingKind>([
    "SALE", "SALES_ORDER", "ESTIMATE", "CHALLAN",
]);
let officeKitSeq = 0;
/** A fresh key for a payment / charge row. Module scope: the React Compiler
 *  lint cannot tell the row makers only run in handlers and effects, and flags
 *  Math.random inside the component as an impure render. */
const newRowId = (prefix: string) => `${prefix}${Date.now()}${Math.random().toString(36).slice(2, 6)}`;

/** One grid for the "+ Add Account" heading and its rows, so the columns line
 *  up: ledger · description · amount · GST rate · GST amount · total · ×. */
const CHARGE_ROW_GRID = "grid grid-cols-[1fr_1.3fr_8.5rem_5.5rem_5.5rem_6rem_2rem] gap-2 items-center";

/** A saved (before-GST) rate as the PRICE column shows it: inclusive mode
 *  re-shows it with GST, rounded to 2dp so the line total matches the server's
 *  recompute to the paisa (save back-divides by 1 + tax). Edit, Duplicate and
 *  service rows all re-open through this, so none can show the other mode. */
function shownRateFromSaved(excl: number | string, taxRate: number | string | null | undefined, inclusive: boolean): number {
    const e = typeof excl === "string" ? parseFloat(excl) : excl;
    const tr = typeof taxRate === "string" ? parseFloat(taxRate) : (taxRate ?? 0);
    return inclusive && tr > 0 ? Math.round(e * (1 + tr / 100) * 100) / 100 : e;
}

/** Where a voucher kind's column preferences are remembered (useLocalState). */
const prefsKeyFor = (kind: string) => `saleVoucherPage.columnPrefs.v4.${kind}`;

/** One "+ Add Account" row as the form holds it. */
type ChargeRow = {
    id: string;
    accountId: number | null;
    account: GlAccount | null;
    description: string;
    amount: string;  // freeform, allows leading minus
    /// GST % ("" = no GST). The typed amount is before GST, or the total
    /// when "Price includes tax" is on — chargeRowFromTyped splits it.
    taxRate: string;
};

/** A saved charge row as GET /api/inventory/vouchers/[id] returns it. */
type SavedCharge = {
    id?: number;
    accountId: number;
    amount: string | number;
    description: string | null;
    account?: { id: number; name: string } | null;
    // Present only on a SERVICE row — see ChargeInput in
    // shared/lib/accountancy/settlement.ts.
    serviceId?: number | null;
    serviceName?: string | null;
    note?: string | null;
    quantity?: number | null;
    rate?: number | null;
    taxRate?: number | null;
    taxAmount?: number | null;
    /// Set on rows the system adds (loyalty, coupon, bundle claw-back).
    chargeKind?: string | null;
};

/**
 * A bill's saved charge rows → the form. They come back in one list but are
 * two different things: a SERVICE row (it carries serviceId) goes back into
 * the items table as the service line the operator typed, every other row is
 * a plain "+ Add Account" row. Shared by re-open (edit) and Duplicate, so a
 * copy can never come back with less than an edit shows.
 *
 * Both are saved BEFORE GST. In "Price includes tax" mode a service's rate is
 * shown inclusive (rounded to 2dp, the product lines' round-trip) and a charge
 * row shows its saved total (amount + its GST), so re-opening never moves it.
 */
function formFromSavedCharges(saved: SavedCharge[], inclusive: boolean): { serviceLines: LineState[]; plainCharges: ChargeRow[] } {
    const serviceLines = saved
        .filter((c) => c.serviceId != null)
        .map((c) => {
            const taxRate = Number(c.taxRate ?? 0);
            const shownRate = shownRateFromSaved(Number(c.rate ?? c.amount), taxRate, inclusive);
            return reprice({
                ...newLine(),
                service: {
                    id: c.serviceId as number,
                    name: c.serviceName ?? c.account?.name ?? "Service",
                    taxRate,
                    defaultPricePaise: null,
                },
                quantity: String(Number(c.quantity ?? 1)),
                rate: String(shownRate),
                taxRate: taxRate > 0 ? String(taxRate) : "",
                description: c.note ?? "",
                showDescription: !!c.note,
            }, inclusive);
        });
    // Amount is stored signed; the form keeps it signed (typed "-50").
    const plainCharges = saved
        .filter((c) => c.serviceId == null)
        .map((c): ChargeRow => {
            const taxRate = Number(c.taxRate ?? 0);
            const net = Number(c.amount);
            const shown = inclusive && taxRate > 0
                ? Math.round((net + Number(c.taxAmount ?? 0)) * 100) / 100
                : net;
            return {
                id: c.id != null ? `cdb${c.id}` : newRowId("c"),
                accountId: c.accountId,
                account: c.account ? ({ id: c.account.id, name: c.account.name } as GlAccount) : null,
                description: c.description ?? "",
                amount: String(shown),
                taxRate: taxRate > 0 ? String(taxRate) : "",
            };
        });
    return { serviceLines, plainCharges };
}

/** Saved shipping (gross + the GST inside it) → the form's amount before GST
 *  and rate. An old bill with no GST saved opens at "No GST", so editing it
 *  never quietly adds tax. */
function shippingFormFromSaved(gross: number, tax: number): { shippingAmt: string; shippingGstRate: string } {
    const net = round2(gross - tax);
    return {
        shippingAmt: net > 0 ? String(net) : "",
        shippingGstRate: gross > 0 ? String(shippingRateFromSaved(gross, tax)) : "",
    };
}


// ── Component ──────────────────────────────────────────────────────────────

function TradingVoucherPageInner({ kind = "SALE" }: { kind?: TradingKind } = {}) {
    const copy = PER_KIND[kind];
    const router = useRouter();
    // Leaving an edit lands on the Item Ledger — or Work Flow, for someone the page
    // lock (pageAccess.ts) keeps out of it, so the exit never ends on "no access".
    const canOpen = useCanOpenPage();
    const itemLedgerOrHome = canOpen("/office/inventory/inventory-details") ? "/office/inventory/inventory-details" : NO_ACCESS_HOME;
    const searchParams = useSearchParams();
    const activeBranchId = useActiveBranchStore((s) => s.activeBranchId);
    // LOCAL calendar day, not the UTC one. `toISOString()` converts the instant
    // to UTC first, so between 00:00 and 05:30 IST it yields YESTERDAY — the
    // voucher date (line ~326 and the New-Sale reset) would silently pre-fill a
    // day early on any bill raised before dawn.
    const today = todayIso();

    // Close / Cancel / Back — go back if there's tab history, otherwise fall
    // Close / back behaviour:
    //   • Same-tab navigation (e.g. Day Book → form): router.back() returns
    //     to the caller without disturbing any other view.
    //   • New-tab open (ButtonBar uses window.open("…", "_blank")):
    //     history.length === 1, so router.back() is a silent no-op.
    //     window.close() closes the script-opened tab in Chrome/Firefox.
    //   • Manually-typed URL: window.close() silently fails — acceptable.
    const closeForm = () => {
        if (typeof window === "undefined") return;
        if (window.history.length > 1) {
            router.back();
        } else {
            window.close();
        }
    };


    // Edit mode: /sale?voucherId=4 → fetch the voucher, prefill the form,
    // PATCH on save. Set once on mount and locked in; subsequent param
    // changes do not retrigger the fetch (would discard user edits).
    const voucherIdParam = searchParams.get("voucherId");
    // parentId → deep-link "convert from parent" (Settle Challan → + Sale Invoice):
    // the parent picker auto-selects it on mount and copies its lines + party.
    const parentIdParam = searchParams.get("parentId");
    const editVoucherId = voucherIdParam ? Number(voucherIdParam) : null;
    const isEditing = editVoucherId != null && Number.isFinite(editVoucherId);
    const [editLoading, setEditLoading] = useState(isEditing);
    const [editingRef, setEditingRef] = useState<string | null>(null);
    // Whether the voucher being edited is already POSTED — drives the
    // "saving will reverse + re-post" warning and skips the explicit POST
    // /post step on Save (server's PATCH already re-posts atomically).
    const [editingWasPosted, setEditingWasPosted] = useState(false);
    // Loaded voucher's lifecycle fields — handed to the inline LifecycleActions
    // bar in the footer when editing a posted voucher.
    const [loadedLifecycle, setLoadedLifecycle] = useState<{ status: string; cancelledAt: string | null } | null>(null);
    // Spine id of the voucher being edited — what a bill-wise link points at.
    const [spineId, setSpineId] = useState<number | null>(null);
    const [linkOpen, setLinkOpen] = useState(false);

    // Inline lifecycle bar permissions — same rules as the row 3-dot menu.
    const { data: session, status: sessionStatus } = useSession();
    const permissions = (session?.user as { permissions?: string[] } | undefined)?.permissions ?? [];
    const holds = (id: string | null) => id != null && hasPermissionWithScope(permissions, id);
    const canCancel = holds(requiredVoucherPermission(kind, "cancel"));
    const canDelete = holds(requiredVoucherPermission(kind, "delete"));
    const canHardDelete = canDelete;
    // Posting is a separate permission — a create-but-not-post user keeps only Save
    // Draft. Matches the route's per-kind post check exactly. While the session is
    // still loading, permissions is a false empty [] — don't let that flash Save
    // hidden; only narrow down once we actually know.
    const canPost = sessionStatus === "loading" || holds(requiredVoucherPermission(kind, "post"));
    // Raising a customer's credit limit from the refusal dialog — the same
    // permission the Contacts profile card asks for, and the same one the PATCH
    // route enforces. A user without it sees the figures and no input.
    const canEditCreditLimit = hasPermissionWithScope(permissions, PERMISSIONS.CUSTOMERS_EDIT);
    // Set when a save is refused for want of credit: the server's figures plus
    // the save to run again once the limit is raised.
    const [creditBlock, setCreditBlock] = useState<{ detail: CreditLimitDetail; retry: () => void } | null>(null);
    // Voucher's saved paymentAccountId — paired with cashBankAccounts via a
    // dedicated effect so the picker resolves once both have loaded.
    const [pendingPaymentAccountId, setPendingPaymentAccountId] = useState<number | null>(null);

    const [saving, setSaving] = useState(false);
    const [lines, setLines] = useState<LineState[]>([newLine()]);
    const [bundleSnapshots, setBundleSnapshots] = useState<Record<string, VoucherBundleSnapshotKit>>({});
    const bundleSnapshotsRef = useRef<Record<string, VoucherBundleSnapshotKit>>({});
    useEffect(() => { bundleSnapshotsRef.current = bundleSnapshots; });
    const [parentReturnCtx, setParentReturnCtx] = useState<{
        bundleSnapshot: VoucherBundleSnapshotDoc | null;
        priorClawBackByKit: Record<string, number>;
        origLines: {
            productId: number;
            kitGroupId: string | null;
            soldQty: number;
            alreadyReturnedQty: number;
            origDiscountAmt: number;
            origBundleDiscountExcl: number;
        }[];
    } | null>(null);
    const parentReturnCtxRef = useRef(parentReturnCtx);
    useEffect(() => { parentReturnCtxRef.current = parentReturnCtx; });

    /// Which item line the operator is typing on — 15 columns wide, so without
    /// this it is easy to key a rate into the wrong row.
    const { rowProps: lineRowProps, isActive: isActiveLine } = useActiveRow<number>();
    // After addLine() (button click or Enter on last-row Amount) this holds
    // the new row's id. React's `autoFocus` only fires on mount, which is
    // exactly when the new InvProductCombobox renders — so we just thread the
    // id into its autoFocus prop. No clear-after-focus needed.
    const [lastFocusRowId, setLastFocusRowId] = useState<number | null>(null);
    // CREDIT is the default — most sales need a party on file so the
    // outstanding can be tracked. CASH is the walk-in / counter mode.
    // Non-GL kinds (orders, GRN, challan, rejections) keep CREDIT — they don't
    // render the CASH pill, so payMode never toggles for them.
    const [payMode, setPayMode] = useState<"CREDIT" | "CASH">("CREDIT");
    // Parent voucher linkage (GRN→PO, Challan→SO, etc.) — saved as
    // refVoucherId on the InvVoucher row. Picker only renders when
    // copy.linkParentType is set.
    const [parentLink, setParentLink] = useState<{ id: number; reference: string } | null>(null);
    // Challan-only print toggle. Persisted as InvVoucher.showPrices; the print
    // reads it back (voucherReceiptSample.ts, ThermalReceiptPreview.tsx).
    const [showPricesOnPrint, setShowPricesOnPrint] = useState(true);
    const [party, setParty] = useState<PickedParty | null>(null);
    const partyPickerRef = useRef<PartySearchAndCreateHandle>(null);
    // Auto-focus the party picker on first mount so the user lands keyboard-
    // first on Party (Tally-style). No-op on CASH mode (component isn't
    // rendered) and on edit mode (party already populated; the picker locks).
    useEffect(() => {
        partyPickerRef.current?.focus();

    }, []);
    // CASH walk-in fields — free-form name + phone. Stored on the voucher as
    // partyName / partyPhone strings only; no Person / Account row is created.
    const [walkInName, setWalkInName] = useState("");
    const [walkInPhone, setWalkInPhone] = useState("");
    // Picked-party snapshot — outstanding balance + address fetched on pick.
    const [partySnapshot, setPartySnapshot] = useState<{ balance: number; address: string | null }>({ balance: 0, address: null });
    // Cash / Bank ledger picker — which Account row receives the payment.
    // null = backend falls back to the legacy name-based "Cash-in-Hand" lookup.
    // After Layer 7d this is just the default account suggested when the
    // operator clicks "+ More payment option"; actual tender rows live in
    // the `tenders` state below. Removed in Layer 7g.
    const [paymentAccount, setPaymentAccount] = useState<GlAccount | null>(null);
    const [cashBankAccounts, setCashBankAccounts] = useState<GlAccount[]>([]);
    // Remembers the last "Received In" account the operator picked on this
    // voucher kind (e.g. switched Cash → a specific Bank), so the next new
    // voucher opens with that same account instead of always resetting to
    // Cash-in-Hand. Scoped per kind — a Sale's bank pick shouldn't leak into
    // Purchase's tender default.
    const LAST_PAYMENT_KEY = `voucherPage.lastPaymentAccountId.${kind}`;

    // Multi-tender state. Each row = one Dr (sale) / one Cr (purchase) on
    // the counter side of the JE. Customer-AR portion is auto-computed as
    // (totalAmount − Σ tenders) and rendered as a read-only "Balance" row;
    // on save it's appended as a real tender pointing at the party's
    // ledger account so every JE debit is backed by an explicit row.
    type TenderRow = {
        id: string;                                                 // stable local id
        accountId: number | null;
        account: GlAccount | null;
        amount: string;                                                 // freeform input
        method: "CASH" | "BANK_TRANSFER" | "CARD" | "CHEQUE" | "MOBILE_PAYMENT" | "OTHER" | "";
        reference: string;
    };
    const newTender = (account: GlAccount | null = null, amount = ""): TenderRow => ({
        id: newRowId("t"),
        accountId: account?.id ?? null,
        account,
        amount,
        method: "",
        reference: "",
    });
    const [tenders, setTenders] = useState<TenderRow[]>([]);

    // Additional GL legs ("+ Add Account" rows below the items table).
    // Each row = one extra JE leg (e.g. Cr Packing Income, Dr Insurance
    // Expense). Amount is signed at submit time: positive value uses the
    // voucher type's body direction (Cr on sale, Dr on purchase),
    // negative flips. The signed sum (`chargesNet`) is added to the
    // voucher total via calcVoucherTotals.
    const newCharge = (): ChargeRow => ({
        id: newRowId("c"),
        accountId: null,
        account: null,
        description: "",
        amount: "",
        taxRate: "",
    });
    const [charges, setCharges] = useState<ChargeRow[]>([]);
    // All non-cash/bank ledgers operators might want to pick — Income /
    // Expense / Liability ledgers (Packing Income, Service Charges,
    // Insurance, Bank Charges, etc.). Loaded lazily on mount.
    const [chargeAccounts, setChargeAccounts] = useState<GlAccount[]>([]);

    // ── Service catalogue (Settings → Services) ───────────────────────────
    // The sellable/buyable services, added to the bill by name like an item.
    // Only the kinds that move money offer them — see SERVICE_VOUCHER_TYPES.
    const canCarryServices = SERVICE_VOUCHER_TYPES.has(kind);
    const [allServices, setAllServices] = useState<SelectedService[]>([]);
    // Where the "Add service" list sits on screen (null = closed). It is fixed-
    // positioned because the item table's overflow-x-auto box clips anything
    // absolutely positioned inside it.
    const [serviceMenuPos, setServiceMenuPos] = useState<{ left: number; top?: number; bottom?: number; maxHeight: number } | null>(null);
    const serviceMenuOpen = serviceMenuPos !== null;
    const closeServiceMenu = useCallback(() => setServiceMenuPos(null), []);
    const toggleServiceMenu = (btn: HTMLElement) => {
        if (serviceMenuPos) { setServiceMenuPos(null); return; }
        const r = btn.getBoundingClientRect();
        const below = window.innerHeight - r.bottom - 8;
        const above = r.top - 8;
        const left = Math.max(8, Math.min(r.left, window.innerWidth - 428));
        setServiceMenuPos(below >= 240 || below >= above
            ? { left, top: r.bottom + 4, maxHeight: Math.min(320, below) }
            : { left, bottom: window.innerHeight - r.top + 4, maxHeight: Math.min(320, above) });
    };
    useEffect(() => {
        if (!serviceMenuOpen) return;
        window.addEventListener("scroll", closeServiceMenu, true);
        window.addEventListener("resize", closeServiceMenu);
        return () => {
            window.removeEventListener("scroll", closeServiceMenu, true);
            window.removeEventListener("resize", closeServiceMenu);
        };
    }, [serviceMenuOpen, closeServiceMenu]);
    const [header, setHeader] = useState({
        date: today,
        description: "",
        // Shipping as typed: the amount BEFORE GST. Its GST % sits in
        // shippingGstRate — "" = follow the bill's items (resolveShippingGstRate)
        // until the user picks one; a re-opened bill gets its saved rate.
        shippingAmt: "",
        shippingGstRate: "",
        roundOff: "",
        received: "",
        // Blank by default — user fills as needed. Pre-zeroes were noisy.
        discountPct: "",
        discountAmt: "",
        creditPeriodDays: "",
        // Bill / original-invoice reference — used by PURCHASE, SALE_RETURN,
        // PURCHASE_RETURN. SALE doesn't render the field, leaves these blank.
        refNumber: "",
        refDate: "",
    });

    // Invoice number preview (race-safe ±1 at concurrent save). In edit
    // mode the voucher's own reference is shown instead — see editingRef.
    const [nextRef, setNextRef] = useState("");

    // "Unsaved changes" asks only while the bill really differs from where the
    // user started — a party, product or ledger pick counts, typing a figure
    // and deleting it again does not (useFormChanges). Display values (stock,
    // computed tax, the party's balance) are left out on purpose.
    const { changed, markClean, startProps } = useFormChanges({
        header, payMode, walkInName, walkInPhone,
        party: party ? [party.kind, party.id] : null,
        parent: parentLink?.id ?? null,
        paidInto: paymentAccount?.id ?? null,
        lines: lines.map((l) => [
            l.product?.id ?? null, l.service?.id ?? null, l.quantity, l.freeQty, l.rate, l.mrpRupees,
            l.discountPct, l.discountAmt, l.taxRate, l.amountInput, l.description,
        ]),
        tenders: tenders.map((t) => [t.accountId, t.amount, t.method, t.reference]),
        charges: charges.map((c) => [c.accountId, c.description, c.amount, c.taxRate]),
    });
    const [closeDialogOpen, setCloseDialogOpen] = useState(false);
    const handleClose = () => {
        if (changed) { setCloseDialogOpen(true); } else { closeForm(); }
    };
    // Esc = Back, from anywhere in the form — inputs included, so the unsaved-
    // changes prompt can fire mid-typing. The prompt itself, a party / product
    // dialog or an open list take their own Esc first (see useEscape), so one
    // press never both closes the prompt and leaves the page.
    useEscape(handleClose, { inInputs: true });

    // Browser-level guard for tab close / refresh / external navigations: the
    // OS-native "leave site?" prompt while the bill has changes. Our in-app
    // close paths (Cancel, the top-bar X / back arrow, Esc) use the friendlier
    // Stay / Save Draft / Discard dialog.
    useEffect(() => {
        if (!changed) return;
        const onBeforeUnload = (e: BeforeUnloadEvent) => {
            e.preventDefault();
            e.returnValue = "";
        };
        window.addEventListener("beforeunload", onBeforeUnload);
        return () => window.removeEventListener("beforeunload", onBeforeUnload);
    }, [changed]);
    useEffect(() => {
        if (isEditing) return;
        axios.get<{ reference: string }>(`/api/inventory/vouchers/next-ref?type=${copy.nextRefType}`)
            .then((r) => setNextRef(r.data.reference))
            .catch(() => setNextRef(""));
    }, [isEditing, copy.nextRefType]);

    // ── Party preload ──────────────────────────────────────────────────────
    // Quick Actions clicked while a customer profile was open stashes that
    // party for exactly one mount (see activePartyStore). Credit mode, party
    // locked in — the same state a hand-pick leaves behind.
    useEffect(() => {
        if (isEditing) return;
        const p = consumePreloadParty();
        if (!p) return;
        // eslint-disable-next-line react-hooks/set-state-in-effect -- the preload party is consumed from activePartyStore exactly once, after mount (a render-time read would consume it twice in StrictMode)
        setPayMode("CREDIT");
        setParty(p);
        // eslint-disable-next-line react-hooks/exhaustive-deps -- the preload is consumed exactly once, on mount
    }, []);

    // ── Duplicate hydration ────────────────────────────────────────────────
    // ⋮ → Duplicate on a sibling voucher stashes the source's data in
    // sessionStorage and navigates here.  We consume + clear it on mount so a
    // refresh starts blank.  Reference is allocated only when the user
    // explicitly Saves; abandoning the form leaves zero side effects.
    useEffect(() => {
        if (isEditing) return;
        const dup = consumeDuplicate(kind);
        if (!dup) return;

        // Header: date + description.  Other header fields keep their defaults.
        // eslint-disable-next-line react-hooks/set-state-in-effect -- the Duplicate stash lives in sessionStorage and is consumed (removed) here, so it is read once after mount, never during render
        setHeader((h) => ({
            ...h,
            date: dup.date,
            description: dup.narration ?? "",
        }));

        // Lines: map the source's rich line records into LineState.
        type SrcLine = {
            productId?: number;
            quantity?: number | string;
            rate?: number | string;
            freeQty?: number | string | null;
            discountPct?: number | string;
            discountAmt?: number | string;
            bundleDiscountAmt?: number | string | null;
            kitGroupId?: string | null;
            bundleId?: number | null;
            bundleName?: string | null;
            taxRate?: number | string;
            taxAmount?: number | string;
            description?: string | null;
            note?: string | null;
            product?: { id: number; sku: string; name: string; unit?: { code: string; label: string } };
        };
        const srcLines = dup.lines as SrcLine[];
        const fmtNum = (x: number | string | null | undefined): string => {
            if (x == null) return "";
            const n = typeof x === "string" ? parseFloat(x) : x;
            if (!Number.isFinite(n) || n === 0) return "";
            return String(n);
        };
        // Services, "+ Add Account" rows and shipping ride in the stash's
        // extras (DayBookActionsMenu) and come back exactly as an edit shows
        // them. Rows the system adds itself (loyalty, coupon, bundle claw-back)
        // belong to the source bill, not to a copy.
        const dupExtras = (dup.extras ?? {}) as { charges?: SavedCharge[]; shippingAmt?: number | string; shippingTaxAmt?: number | string };
        // The remembered "Price includes tax" choice, read now: on mount the
        // form's own copy (useLocalState) has not been restored yet.
        const dupInclusive = readLocalState<Partial<ColumnPrefs>>(prefsKeyFor(kind))?.rateInclTax
            ?? copy.party === "Sundry Debtors";   // DEFAULT_PREFS.rateInclTax
        const dupCharges = formFromSavedCharges(
            (dupExtras.charges ?? []).filter((c) => !c.chargeKind),
            dupInclusive,
        );
        if (dupCharges.plainCharges.length > 0) setCharges(dupCharges.plainCharges);
        const dupShipGross = Number(dupExtras.shippingAmt ?? 0);
        if (dupShipGross > 0) {
            const ship = shippingFormFromSaved(dupShipGross, Number(dupExtras.shippingTaxAmt ?? 0));
            setHeader((h) => ({ ...h, ...ship }));
        }
        if (srcLines.length > 0 || dupCharges.serviceLines.length > 0) {
            setLines([...srcLines
                .filter((l) => l.product != null)
                .map((l) => {
                    const kitDisc = Number(l.bundleDiscountAmt ?? 0) || 0;
                    const totalDisc = Number(l.discountAmt ?? 0) || 0;
                    const nonBundleDisc = kitDisc > 0 ? Math.max(0, round2Bundle(totalDisc - kitDisc)) : totalDisc;
                    return {
                        id: nextLineId(),
                        service: null,
                        product: {
                            id: l.product!.id,
                            sku: l.product!.sku,
                            name: l.product!.name,
                            unitCode: l.product!.unit?.code ?? "",
                            stock: null,
                            salePrice: null,
                            costPrice: null,
                            mrp: null,
                        },
                        quantity: l.quantity != null ? String(typeof l.quantity === "string" ? parseFloat(l.quantity) : l.quantity) : "1",
                        freeQty: fmtNum(l.freeQty ?? null),
                        // Saved before GST — shown the way this form's PRICE column
                        // reads it (it used to go in as-is, so in inclusive mode
                        // every copied item lost its GST).
                        rate: l.rate != null ? String(shownRateFromSaved(l.rate, l.taxRate, dupInclusive)) : "",
                        mrpRupees: "",
                        discountPct: fmtNum(l.discountPct),
                        discountAmt: fmtNum(nonBundleDisc),
                        bundleDiscountAmt: kitDisc,
                        kitGroupId: l.kitGroupId ?? null,
                        bundleId: l.bundleId ?? null,
                        bundleName: l.bundleName ?? null,
                        taxRate: fmtNum(l.taxRate),
                        taxAmount: fmtNum(l.taxAmount),
                        amountInput: "",
                        description: readLineText(l, l.product).note ?? "",
                        showDescription: !!readLineText(l, l.product).note,
                    };
                }), ...dupCharges.serviceLines]);
        }
        const dupBundleSnap = dup.bundleSnapshotJson as VoucherBundleSnapshotDoc | null | undefined;
        if (dupBundleSnap?.kits?.length) {
            const snapMap: Record<string, VoucherBundleSnapshotKit> = {};
            for (const k of dupBundleSnap.kits) snapMap[k.kitGroupId] = k;
            setBundleSnapshots(snapMap);
        }

        // Party: leave the picker empty so the user re-confirms — pre-fill the
        // walk-in name field as a hint if the source had a free-form party.
        const stashedParty = dup.party;
        if (stashedParty?.name) {
            setWalkInName(stashedParty.name);
            if (stashedParty.phone) setWalkInPhone(stashedParty.phone);
        }

        toast.success("Duplicated — review and Save to create a new voucher");
        // eslint-disable-next-line react-hooks/exhaustive-deps -- the duplicate stash is read once, on mount
    }, []);

    // Pre-fill credit period from OrgDefaults on new vouchers (create mode only).
    useEffect(() => {
        if (isEditing || !copy.showPaymentTerms) return;
        getOrgDefaults()
            .then((d) => {
                const days = kind === "PURCHASE"
                    ? d.defaultPurchaseCreditPeriod
                    : d.defaultSaleCreditPeriod;
                if (days == null) return;
                setHeader((h) => ({ ...h, creditPeriodDays: String(days) }));
            })
            .catch(() => {/* silent — defaults are optional */ });
    }, [isEditing, kind, copy.showPaymentTerms]);

    // Round Off is optional (Vyapar pattern): unchecked → hidden + treated as 0.
    // When the checkbox is ticked, the value AUTO-computes to whatever brings
    // Total to the nearest whole rupee (Math.round(preRound) - preRound). If
    // the user types into the input directly, we flip `roundOffManuallyEdited`
    // and stop auto-recomputing so the manual override sticks.
    // A new voucher starts TICKED on every kind, the supplier side too — untick
    // it when the supplier's bill was not rounded. Re-opening a saved voucher
    // keeps what it was saved with (the edit prefill below), so an old bill's
    // total never moves.
    const [enableRoundOff, setEnableRoundOff] = useState(true);
    const [roundOffManuallyEdited, setRoundOffManuallyEdited] = useState(false);
    // Edit open: the saved round-off, waiting to be compared with what auto
    // rounding gives on the loaded lines (see the auto round-off below).
    const [savedRoundOffToCheck, setSavedRoundOffToCheck] = useState<number | null>(null);

    // ── Column / feature visibility (persisted) ───────────────────────────
    type ColumnPrefs = {
        freeQty: boolean;
        mrpHint: boolean;
        lineDiscount: boolean;
        lineTax: boolean;
        lineDescription: boolean;
        overallDiscount: boolean;
        /// true = PRICE column shows/accepts tax-inclusive rate; false =
        /// exclusive. Default depends on kind (see DEFAULT_PREFS below). On
        /// PURCHASE the MRP column is always editable regardless of this toggle.
        rateInclTax: boolean;
    };
    // Customer-facing kinds (party = Sundry Debtors) default to tax-inclusive
    // rates (retail-style MRP entry); supplier-facing kinds (Sundry Creditors)
    // default to exclusive (bills quote pre-tax rates). Derived from the
    // existing party field rather than a separate kind list.
    const DEFAULT_PREFS: ColumnPrefs = {
        freeQty: true,
        mrpHint: true,
        lineDiscount: true,
        lineTax: true,
        lineDescription: true,
        overallDiscount: true,
        rateInclTax: copy.party === "Sundry Debtors",
    };
    // v4: prefs now keyed per voucher kind so Sale/Purchase/etc. remember
    // their own rateInclTax (and other column prefs) independently instead
    // of sharing one global browser setting (2026-07-30).
    const PREFS_KEY = prefsKeyFor(kind);
    // Remembered in this browser (useLocalState restores after mount); what was
    // saved is laid over this kind's defaults, so a new column starts at its default.
    const [savedPrefs, setSavedPrefs] = useLocalState<Partial<ColumnPrefs>>(PREFS_KEY, {});
    const prefs: ColumnPrefs = { ...DEFAULT_PREFS, ...savedPrefs };
    const setPrefs = (update: (p: ColumnPrefs) => ColumnPrefs) =>
        setSavedPrefs((saved) => update({ ...DEFAULT_PREFS, ...saved }));
    const prefsRef = useRef<ColumnPrefs>(DEFAULT_PREFS);
    useEffect(() => { prefsRef.current = prefs; });

    const bundleKitStatus = useMemo(() => {
        const status = new Map<string, { bundleName: string; isValid: boolean; reason: string | null }>();
        const byKit = new Map<string, LineState[]>();
        for (const l of lines) {
            if (!l.kitGroupId || !l.product) continue;
            const arr = byKit.get(l.kitGroupId);
            if (arr) arr.push(l);
            else byKit.set(l.kitGroupId, [l]);
        }
        for (const [kg, kitLines] of byKit) {
            const snap = bundleSnapshots[kg];
            if (!snap) continue;
            const evalRes = evaluateBundleRuleForLines(
                snap,
                kitLines.map((l) => {
                    const tr = parseFloat(l.taxRate) || 0;
                    const rawRate = parseFloat(l.rate) || 0;
                    const excl = prefs.rateInclTax && tr > 0 ? rawRate / (1 + tr / 100) : rawRate;
                    return {
                        productId: l.product!.id,
                        qty: parseFloat(l.quantity) || 0,
                        unitPriceIncl: round2Bundle(excl * (1 + tr / 100)),
                        taxRate: tr,
                    };
                }),
            );
            status.set(kg, { bundleName: snap.bundleName, isValid: evalRes.isValid, reason: evalRes.reason });
        }
        return status;
    }, [lines, bundleSnapshots, prefs.rateInclTax]);
    // handleProductSelect is a stable useCallback, so it cannot read `lines`
    // directly — it needs to know what is already on the bill to merge a
    // repeated item. Same trick as prefsRef above.
    const linesRef = useRef<LineState[]>([]);
    useEffect(() => { linesRef.current = lines; });
    // Which row we blanked after merging a repeat, and how many times — the
    // item box clears its text off this (see InvProductCombobox's clearNonce).
    const [clearedRow, setClearedRow] = useState<{ id: number; n: number } | null>(null);
    const togglePref = (k: keyof ColumnPrefs) => setPrefs((p) => ({ ...p, [k]: !p[k] }));


    // ── Edit mode: fetch the voucher and prefill all form state ──────────
    // Run once on mount when `?voucherId=` is set. The fetch payload is the
    // standard GET /api/inventory/vouchers/[id] response (header + lines +
    // product info). Anything we can't fully reconstruct (party-table
    // snapshot, product cost / sale prices for line rate auto-fill) is
    // stubbed with null — the user can still hand-edit any cell.
    const backToLedger = useEffectEvent(() => router.push(itemLedgerOrHome));
    const editInPos = useEffectEvent((id: number) => router.replace(`/vouchers/pos/new?voucherId=${id}`));
    useEffect(() => {
        if (!isEditing || editVoucherId == null) return;
        let cancelled = false;
        axios.get<{
            id: number;
            reference: string;
            date: string;
            status: string;
            type: string;
            description: string;
            partyName: string | null;
            partyType: string | null;
            partyId: number | null;
            partyPhone: string | null;
            partyAddress: string | null;
            /// Canonical party ledger from the voucher spine (universalVoucher
            /// .partyAccountId). Needed to tell the auto-appended AR tender row
            /// apart from real cash/bank tenders on edit-load.
            accountId: number | null;
            /// The spine id. `id` above is the VoucherDetail id — a different id
            /// space — and a bill-wise link points at the spine.
            universalVoucherId: number | null;
            paymentMode?: string | null;
            paymentAccountId?: number | null;
            creditPeriodDays: number | null;
            refNumber: string | null;
            refDate: string | null;
            refVoucherId: number | null;
            refVoucher?: { id: number; reference: string } | null;
            shippingAmt: string | number;
            /** GST inside shippingAmt (which is gross). 0 on bills saved before it was asked. */
            shippingTaxAmt?: string | number | null;
            roundOff: string | number;
            /** The Round Off tick as saved; null on vouchers from before it was stored. */
            roundOffOn?: boolean | null;
            discountPct: string | number | null;
            discountAmt: string | number | null;
            amountReceived?: string | number;
            showPrices?: boolean;
            bundleSnapshotJson?: VoucherBundleSnapshotDoc | null;
            lines: {
                id: number;
                productId: number;
                description: string | null;
                note: string | null;
                quantity: string | number;
                freeQty: string | number | null;
                rate: string | number;
                discountPct: string | number;
                discountAmt: string | number;
                bundleDiscountAmt?: string | number | null;
                kitGroupId?: string | null;
                bundleId?: number | null;
                bundleName?: string | null;
                taxRate: string | number;
                taxAmount: string | number;
                amount: string | number;
                product: { id: number; sku: string; name: string; unit: { code: string; label: string } };
            }[];
            tenders?: {
                id: number;
                accountId: number;
                amount: string | number;
                method: string | null;
                reference: string | null;
                account: { id: number; name: string };
            }[];
            charges?: SavedCharge[];
        }>(`/api/inventory/vouchers/${editVoucherId}`)
            .then((r) => {
                if (cancelled) return;
                const v = r.data;
                if (v.type === "POS") {
                    // POS sales edit in the POS screen — it preserves the POS-specific
                    // loyalty / coupon / gift-card charge rows the office form would drop
                    // (which corrupted the Balance Sheet). Send the user there.
                    editInPos(editVoucherId);
                    return;
                }
                if (v.status === "CANCELLED") {
                    toast.error("This voucher is cancelled. Use Duplicate to create a fresh copy.");
                    backToLedger();
                    return;
                }
                setEditingRef(v.reference);
                setEditingWasPosted(v.status === "POSTED");
                setLoadedLifecycle({ status: v.status, cancelledAt: (v as { cancelledAt?: string | null }).cancelledAt ?? null });

                // Lines → LineState mapping. Stub salePrice / costPrice as
                // null on the SelectedProduct stub; rate auto-fill only
                // triggers on fresh product selects, so this is safe.
                const fmtNum = (x: string | number | null | undefined): string => {
                    if (x == null) return "";
                    const n = typeof x === "string" ? parseFloat(x) : x;
                    if (!Number.isFinite(n) || n === 0) return "";
                    return String(n);
                };
                const productLines: LineState[] = v.lines.map((l) => ({
                    id: nextLineId(),
                    service: null,
                    product: {
                        id: l.product.id,
                        sku: l.product.sku,
                        name: l.product.name,
                        unitCode: l.product.unit.code,
                        stock: null,
                        salePrice: null,
                        costPrice: null,
                        mrp: null,
                    },
                    quantity: String(typeof l.quantity === "string" ? parseFloat(l.quantity) : l.quantity),
                    freeQty: fmtNum(l.freeQty),
                    // DB stores the EXCLUSIVE rate. When the form displays tax-inclusive
                    // prices, re-show the inclusive value (excl x (1+tax)) so the total
                    // round-trips — save back-divides by (1+tax). Mirrors the parent-pick copy.
                    // Read through the REF, not `prefs`: this effect's closure froze
                    // the DEFAULT prefs; the saved preference lands separately.
                    rate: String(shownRateFromSaved(l.rate, l.taxRate, prefsRef.current.rateInclTax)),
                    // Restore MRP from the saved line (mrpPaise → ₹).
                    mrpRupees: (l as { mrpPaise?: number | null }).mrpPaise != null
                        ? String(((l as { mrpPaise?: number | null }).mrpPaise as number) / 100)
                        : "",
                    discountPct: fmtNum(l.discountPct),
                    discountAmt: fmtNum(l.discountAmt),
                    taxRate: fmtNum(l.taxRate),
                    taxAmount: fmtNum(l.taxAmount),
                    amountInput: "",
                    description: readLineText(l, l.product).note ?? "",
                    showDescription: !!readLineText(l, l.product).note,
                    kitGroupId: l.kitGroupId ?? null,
                    bundleId: l.bundleId ?? null,
                    bundleName: l.bundleName ?? null,
                    bundleDiscountAmt: l.bundleDiscountAmt != null ? Number(l.bundleDiscountAmt) : 0,
                }));
                if (v.bundleSnapshotJson?.kits?.length) {
                    const snapMap: Record<string, VoucherBundleSnapshotKit> = {};
                    for (const k of v.bundleSnapshotJson.kits) snapMap[k.kitGroupId] = k;
                    setBundleSnapshots(snapMap);
                }

                // A bill with no party can only be a cash sale — counter bills
                // may carry a mode other than "CASH", and opening one as CREDIT
                // leaves it unsaveable (credit needs a party).
                const asCash = v.paymentMode === "CASH" || v.partyId == null;
                setPayMode(asCash ? "CASH" : "CREDIT");
                if (v.paymentAccountId != null) setPendingPaymentAccountId(v.paymentAccountId);

                // Party prefill — for CREDIT we set the picker via its handle;
                // for CASH the walk-in fields take it. We populate both sides
                // so the form re-renders without a re-fetch.
                if (asCash) {
                    setWalkInName(v.partyName ?? "");
                    setWalkInPhone(v.partyPhone ?? "");
                } else if (v.partyId != null && v.partyType) {
                    setParty({
                        id: v.partyId,
                        kind: (v.partyType === "customer" || v.partyType === "company")
                            ? v.partyType
                            : "customer",
                        name: v.partyName ?? "",
                        phone: v.partyPhone ?? null,
                        // Without this the save path can't recompute the AR
                        // remainder row, so an edited total no longer foots
                        // against the tenders and the API rejects the save.
                        accountId: v.accountId ?? null,
                    } as PickedParty);
                }

                const overallDiscAmt = v.discountAmt != null ? Number(v.discountAmt) : 0;
                const overallDiscPct = v.discountPct != null ? Number(v.discountPct) : 0;
                const roundOff = Number(v.roundOff ?? 0);
                // Open exactly as saved — ticked or not, even ticked at ₹0.00. Older
                // vouchers carry no tick: a non-zero round-off means it was ticked.
                setEnableRoundOff(v.roundOffOn ?? Math.abs(roundOff) > 0.005);
                // Only the amount is stored, not whether it was typed. Decided on
                // the first render with the loaded lines: equal to auto → it was
                // auto, so it re-rounds as the bill is edited; different → typed
                // by hand (e.g. to match a supplier), so it is kept.
                setRoundOffManuallyEdited(false);
                setSavedRoundOffToCheck(Math.abs(roundOff) > 0.005 ? roundOff : null);
                const ship = shippingFormFromSaved(Number(v.shippingAmt ?? 0), Number(v.shippingTaxAmt ?? 0));
                setHeader({
                    date: v.date ? v.date.slice(0, 10) : todayIso(),
                    description: v.description ?? "",
                    ...ship,
                    roundOff: Math.abs(roundOff) > 0.005 ? roundOff.toFixed(2) : "",
                    received: Number(v.amountReceived ?? 0) > 0 ? String(Number(v.amountReceived)) : "",
                    discountPct: overallDiscPct > 0 ? String(overallDiscPct) : "",
                    discountAmt: overallDiscAmt > 0 ? String(overallDiscAmt) : "",
                    creditPeriodDays: v.creditPeriodDays != null ? String(v.creditPeriodDays) : "",
                    refNumber: v.refNumber ?? "",
                    refDate: v.refDate ? v.refDate.slice(0, 10) : "",
                });
                if (v.refVoucherId && v.refVoucher) {
                    setParentLink({ id: v.refVoucherId, reference: v.refVoucher.reference });
                }
                if (typeof v.showPrices === "boolean") setShowPricesOnPrint(v.showPrices);

                // Hydrate tender rows. Each saved tender carries the
                // resolved Account name so the picker labels render
                // immediately without a second lookup. Filter out the
                // party-AR row (auto-recomputed on save from the Balance);
                // operator-edited tender rows persist as typed.
                //
                // The AR row is what the customer still OWES — it is not money
                // received. Hydrating it would show the unpaid balance as a
                // "Received In" row (labelled "Cash / Bank", since the party
                // ledger isn't in the cash/bank list) and re-post it as a
                // receipt that never happened.
                const partyAccountId = v.accountId ?? null;
                setSpineId(v.universalVoucherId ?? null);
                if (v.tenders && v.tenders.length > 0) {
                    setTenders(v.tenders
                        .filter((t) => partyAccountId == null || t.accountId !== partyAccountId)
                        .map((t, idx) => ({
                            id: `tdb${idx}${Math.random().toString(36).slice(2, 6)}`,
                            accountId: t.accountId,
                            account: { id: t.account.id, name: t.account.name } as GlAccount,
                            amount: String(Number(t.amount)),
                            method: (t.method as TenderRow["method"]) ?? "",
                            reference: t.reference ?? "",
                        })));
                }

                // Services back into the items table, the rest as "+ Add Account" rows.
                const { serviceLines, plainCharges } = formFromSavedCharges(v.charges ?? [], prefsRef.current.rateInclTax);
                const allLines = [...productLines, ...serviceLines];
                setLines(allLines.length === 0 ? [newLine()] : allLines);
                if (plainCharges.length > 0) setCharges(plainCharges);
            })
            .catch(() => {
                if (cancelled) return;
                toast.error("Failed to load voucher for editing");
                backToLedger();
            })
            .finally(() => { if (!cancelled) setEditLoading(false); });
        return () => { cancelled = true; };
    }, [editVoucherId, isEditing]);

    // Load the money ledgers once and pre-select the default till (last-used, else
    // Petty Cash — see pickDefaultTenderAccount).
    // Account rows are enriched with their group so we can filter by
    // cash / bank / OD (see moneyAccount.ts — an OD account is a normal
    // current account for money movement).
    // In edit mode the default is skipped — a separate effect matches the
    // voucher's saved paymentAccountId once both fetches resolve.
    // The two REFERENCE lists on this page — money ledgers and the service
    // catalogue — follow the books; a ledger created at another desk should be
    // selectable here without abandoning a half-written voucher. Only these two
    // re-read: the lines, party and totals being entered are never touched, and
    // the edit-mode prefill is keyed separately so it cannot re-run.
    const [refDataKey, setRefDataKey] = useState(0);
    const refreshRefData = () => setRefDataKey((n) => n + 1);
    useRealtimeTopics(["ledger", "catalogue"], refreshRefData);

    // New voucher only: pre-select the default till and seed one tender row.
    // Reads the latest pick, so a till chosen while the read was out is kept.
    const seedTender = useEffectEvent((cb: GlAccount[]) => {
        if (isEditing) return;
        // Last-used account, else Petty Cash. See pickDefaultTenderAccount
        // (module scope) — reset()-after-save uses the same resolver.
        const cash = pickDefaultTenderAccount(cb, LAST_PAYMENT_KEY);
        if (!paymentAccount) {
            setPaymentAccount(cash);
        }
        // Seed one ready-to-fill Cash tender row so the operator
        // doesn't have to click "+ More payment option" for the
        // common single-tender path. Empty amount — the auto
        // Balance row picks up the remainder until they type.
        setTenders((rows) => rows.length === 0 ? [newTender(cash)] : rows);
    });
    useEffect(() => {
        // A newer read (the books moved again, or a ledger was just made from
        // one of this page's pickers) supersedes this one — never let the
        // older answer land last.
        let cancelled = false;
        axios.get<GlAccount[]>("/api/accountancy/gl-accounts?includeParties=false")
            .then((r) => {
                if (cancelled) return;
                const cb = r.data.filter((a) => isMoneyGroupName(a.group?.name));
                setCashBankAccounts(cb);
                // chargeAccounts = Income/Expense ledgers only (those are
                // the only natures a "+ Add Account" charge line can post
                // to — Packing Income / Discount Allowed / Service Charges /
                // Insurance etc.). Asset/Liability ledgers are excluded even
                // though they aren't money accounts.
                setChargeAccounts(r.data.filter((a) => a.group?.type === "INCOME" || a.group?.type === "EXPENSE"));
                seedTender(cb);
            })
            .catch(() => { if (!cancelled) { setCashBankAccounts([]); setChargeAccounts([]); } });
        return () => { cancelled = true; };
    }, [refDataKey]);

    // Service catalogue — the same active-rows read the POS cart uses, so the
    // counter and the office always offer the identical list.
    useEffect(() => {
        if (!canCarryServices) return;
        let cancelled = false;
        axios.get<SelectedService[]>("/api/pos/services")
            .then((r) => { if (!cancelled) setAllServices(r.data); })
            .catch(() => { if (!cancelled) setAllServices([]); });
        return () => { cancelled = true; };
        // Reloads with the other reference data (refDataKey); canCarryServices is fixed per voucher kind.
    }, [refDataKey, canCarryServices]);

    // Edit-mode payment-account resolver: when both the loaded voucher's
    // paymentAccountId and the cash/bank list are available, pick the match.
    // Done while rendering, and only when one of the two arrives or changes — a
    // later hand pick is left alone.
    const pendingChanged = useValueChange(pendingPaymentAccountId);
    const accountsChanged = useValueChange(cashBankAccounts);
    if ((pendingChanged || accountsChanged) && isEditing && pendingPaymentAccountId != null && cashBankAccounts.length > 0) {
        const match = cashBankAccounts.find((a) => a.id === pendingPaymentAccountId);
        if (match) setPaymentAccount(match);
    }

    // Fetch the picked party's outstanding balance + address so we can show
    // them in the compact info card. accountId / id come straight off
    // PickedParty; we don't need to refetch the name / phone.
    //
    // The balance is summed from the GL by account — the same read as the POS Rcv
    // dialog and the credit gate, signed "due > 0 = owes us" — so a company reads
    // the same way as a person. The address comes from the party's own record.
    if (useValueChange(party) && !party) setPartySnapshot({ balance: 0, address: null });
    useEffect(() => {
        if (!party) return;
        let cancelled = false;
        const balanceReq = party.accountId != null
            ? axios.get<{ due: number }>(`/api/pos/party-balance/${party.accountId}`).then((r) => r.data.due)
            : Promise.resolve(0);
        const detailPath = party.kind === "customer" ? `/api/person/${party.id}` : `/api/companies/${party.id}`;
        const addressReq = axios.get<{ address: string | null }>(detailPath).then((r) => r.data.address ?? null);
        void Promise.allSettled([balanceReq, addressReq]).then(([balance, address]) => {
            if (cancelled) return;
            setPartySnapshot({
                balance: balance.status === "fulfilled" ? balance.value : 0,
                address: address.status === "fulfilled" ? address.value : null,
            });
        });
        return () => { cancelled = true; };
    }, [party]);

    const [showProfit, setShowProfit] = useState(false);
    // "Print after save" + "Thermal" toggles — seeded from the central per-kind
    // soft switches.
    const [printAfterSave, setPrintAfterSave] = useState(() => printAfterSaveDefault(kind));
    const [thermal, setThermal] = useState(() => thermalDefault(kind));
    const [showDescription, setShowDescription] = useState(false);
    // Toggling rateInclTax flips how the entered PRICE is interpreted: the
    // user's typed number stays as-is, but the AMOUNT column re-derives.
    // Without resyncing taxAmount, calcLine would keep the previous mode's
    // stale value and the total would drift.
    const toggleRateInclTax = () => {
        const willBeInclusive = !prefs.rateInclTax;
        setPrefs((p) => ({ ...p, rateInclTax: !p.rateInclTax }));
        // The typed price keeps its number but changes meaning, so discount ₹
        // (from its %) and GST ₹ are both re-derived off the new exclusive rate.
        setLines((ls) => ls.map((l) => {
            if ((parseFloat(l.rate) || 0) === 0 || (parseFloat(l.taxRate) || 0) === 0) return l;
            return reprice(l, willBeInclusive);
        }));
    };

    // ── Line edit helpers (paired %/₹) ────────────────────────────────────
    const applyBundleOrReturnRecalc = (nextLines: LineState[]): LineState[] => {
        if (kind === "SALE_RETURN") return nextLines;
        return recomputeTradingBundleLines(nextLines, bundleSnapshotsRef.current, prefs.rateInclTax);
    };
    const updateLine = (id: number, patch: Partial<LineState>) =>
        setLines((ls) => applyBundleOrReturnRecalc(ls.map((l) => (l.id === id ? { ...l, ...patch } : l))));
    const removeLine = (id: number) =>
        setLines((ls) => applyBundleOrReturnRecalc(ls.filter((l) => l.id !== id)));
    const addLine = () => {
        const fresh = newLine();
        setLines((ls) => [...ls, fresh]);
        setLastFocusRowId(fresh.id);
    };
    // Add a catalogue service as a line. The catalogue price is tax-INCLUSIVE,
    // so serviceLine() converts it to whatever the PRICE column is showing (see
    // its note). Picking the same service twice adds its quantity to the row
    // that is already there, the way scanning the same item twice does.
    const addServiceLine = (svc: SelectedService) => {
        setLines((ls) => {
            const twin = ls.find((l) => l.service?.id === svc.id);
            if (twin) {
                return ls.map((l) => l.id === twin.id
                    ? reprice({ ...l, quantity: String((parseFloat(l.quantity) || 0) + 1) }, prefs.rateInclTax)
                    : l);
            }
            const fresh = serviceLine(svc, prefs.rateInclTax);
            // An untouched blank row (the one every voucher opens with) is
            // replaced rather than left dangling above the service.
            const onlyBlank = ls.length === 1 && !ls[0].product && !ls[0].service && !ls[0].rate;
            return onlyBlank ? [fresh] : [...ls, fresh];
        });
    };

    // Recompute helpers live in tradingVoucherKinds.ts (pure, unit-tested).
    const setLineDiscountPct = (id: number, pct: string) =>
        setLines((ls) => applyBundleOrReturnRecalc(ls.map((l) => (l.id === id ? withDiscountPct(l, pct, prefs.rateInclTax) : l))));
    const setLineDiscountAmt = (id: number, amt: string) =>
        setLines((ls) => applyBundleOrReturnRecalc(ls.map((l) => (l.id === id ? withDiscountAmt(l, amt, prefs.rateInclTax) : l))));
    const setLineTaxRate = (id: number, rate: string) =>
        setLines((ls) => applyBundleOrReturnRecalc(ls.map((l) => (l.id === id ? withTaxFromRate({ ...l, taxRate: rate }, prefs.rateInclTax) : l))));
    const setLineTaxAmount = (id: number, amt: string) =>
        setLines((ls) => applyBundleOrReturnRecalc(ls.map((l) => (l.id === id ? withTaxAmount(l, amt, prefs.rateInclTax) : l))));
    const setLineAmount = (id: number, amt: string) =>
        setLines((ls) => applyBundleOrReturnRecalc(ls.map((l) => (l.id === id ? withLineAmount(l, amt, prefs.rateInclTax) : l))));
    const setLineQtyOrRate = (id: number, patch: { quantity?: string; rate?: string }) =>
        setLines((ls) => applyBundleOrReturnRecalc(ls.map((l) => {
            if (l.id !== id) return l;
            if (kind === "SALE_RETURN" && patch.quantity !== undefined && l.product) {
                const orig = parentReturnCtxRef.current?.origLines.find(
                    (o) => o.productId === l.product!.id && (o.kitGroupId ?? null) === (l.kitGroupId ?? null),
                );
                if (orig && orig.soldQty > 0) {
                    const q = Math.max(0, Math.min(orig.soldQty - orig.alreadyReturnedQty, parseFloat(patch.quantity) || 0));
                    const nextDisc = round2Bundle((orig.origDiscountAmt * q) / orig.soldQty);
                    const nextBundleDisc = round2Bundle((orig.origBundleDiscountExcl * q) / orig.soldQty);
                    return reprice({
                        ...l,
                        ...patch,
                        discountPct: "",
                        discountAmt: nextDisc > 0 ? String(nextDisc) : "",
                        bundleDiscountAmt: nextBundleDisc,
                    }, prefs.rateInclTax);
                }
            }
            return reprice({ ...l, ...patch }, prefs.rateInclTax);
        })));

    const handleProductSelect = useCallback((lineId_: number, product: SelectedProduct | null) => {
        if (product?.bundle != null) {
            if (!BUNDLE_ELIGIBLE_KINDS.has(kind)) {
                toast.error("Virtual bundle products can only be billed on sales, orders, estimates, or delivery challans.");
                setLines((ls) => ls.map((l) => (l.id === lineId_ ? { ...newLine(), id: l.id } : l)));
                setClearedRow((c) => ({ id: lineId_, n: (c?.id === lineId_ ? c.n : 0) + 1 }));
                return;
            }
            if (!product.bundle.isActive || product.bundle.lines.length === 0) {
                toast.error(`${product.name} has no active component items.`);
                return;
            }
            void (async () => {
                type CatalogLookupRow = {
                    id: number;
                    sku: string;
                    name: string;
                    stock?: number | null;
                    effectiveSalePricePaise?: number | null;
                    pricePaise?: number | null;
                    mrpPaise?: number | null;
                    costPaise?: number | null;
                    taxRate?: number | null;
                    unit?: { code: string } | null;
                    bundle?: ProductBundleMeta | null;
                };
                const catalog = await loadProductCatalog<CatalogLookupRow>();
                const byId = new Map(catalog.map((p) => [p.id, p]));
                const bundleOpt: CatalogLookupRow = byId.get(product.id) ?? {
                    id: product.id, sku: product.sku, name: product.name,
                    effectiveSalePricePaise: product.salePrice != null ? Math.round(product.salePrice * 100) : null,
                    mrpPaise: product.mrp != null ? Math.round(product.mrp * 100) : null,
                    taxRate: product.taxRate ?? 0,
                    bundle: product.bundle,
                };
                const def = bundleDefinitionFromCatalog(bundleOpt, byId);
                if (!def || def.lines.length === 0) {
                    toast.error(`Could not load component items for ${product.name}`);
                    return;
                }
                const kg = `kit_${Date.now().toString(36)}_${++officeKitSeq}`;
                const kitSnap = buildVoucherBundleSnapshotKit(kg, def, 1);
                const nextSnaps = { ...bundleSnapshotsRef.current, [kg]: kitSnap };
                setBundleSnapshots(nextSnaps);

                const exploded: LineState[] = kitSnap.lines.map((sl) => {
                    const comp = byId.get(sl.productId);
                    const tr = sl.taxRate ?? comp?.taxRate ?? 0;
                    const inclRate = sl.unitPriceIncl;
                    const dispRate = prefsRef.current.rateInclTax
                        ? round2Bundle(inclRate)
                        : (tr > 0 ? round2Bundle(inclRate / (1 + tr / 100)) : round2Bundle(inclRate));
                    return {
                        ...newLine(),
                        id: nextLineId(),
                        product: {
                            id: sl.productId,
                            sku: comp?.sku ?? "",
                            name: comp?.name ?? sl.name ?? `#${sl.productId}`,
                            unitCode: comp?.unit?.code ?? "PCS",
                            stock: comp?.stock ?? null,
                            salePrice: inclRate,
                            costPrice: comp?.costPaise != null ? comp.costPaise / 100 : null,
                            mrp: comp?.mrpPaise != null ? comp.mrpPaise / 100 : null,
                            taxRate: tr,
                        },
                        quantity: String(sl.fullQty),
                        rate: String(dispRate),
                        mrpRupees: comp?.mrpPaise ? String(comp.mrpPaise / 100) : "",
                        taxRate: tr > 0 ? String(tr) : "",
                        kitGroupId: kg,
                        bundleId: def.id,
                        bundleName: def.productName,
                        bundleDiscountAmt: 0,
                    };
                });

                setLines((ls) => {
                    const idx = ls.findIndex((x) => x.id === lineId_);
                    if (idx === -1) return ls;
                    const before = ls.slice(0, idx);
                    const after = ls.slice(idx + 1);
                    const isLast = idx === ls.length - 1;
                    const joined = [...before, ...exploded, ...after, ...(isLast ? [newLine()] : [])];
                    return recomputeTradingBundleLines(joined, nextSnaps, prefsRef.current.rateInclTax);
                });
                toast.success(`${def.productName} expanded into ${exploded.length} items`);
            })();
            return;
        }
        if (product) {
            const twinIndex = linesRef.current.findIndex((l) => !l.kitGroupId && l.id !== lineId_ && l.product?.id === product.id);
            if (twinIndex !== -1) {
                const twin = linesRef.current[twinIndex];
                const added = parseFloat(linesRef.current.find((l) => l.id === lineId_)?.quantity ?? "1") || 1;
                const total = (parseFloat(twin.quantity) || 0) + added;
                setLines((ls) => ls.map((l) => {
                    // The twin takes the quantity, repriced off it.
                    if (l.id === twin.id) return reprice({ ...l, quantity: String(total) }, prefsRef.current.rateInclTax);
                    // The row being edited goes back to blank, keeping its id so
                    // focus stays exactly where the operator left it.
                    if (l.id === lineId_) return { ...newLine(), id: l.id };
                    return l;
                }));
                setClearedRow((c) => ({ id: lineId_, n: (c?.id === lineId_ ? c.n : 0) + 1 }));
                toast.info(`Already on line ${twinIndex + 1} — quantity now ${total}`);
                return;
            }
        }
        setLines((ls) => {
            const updated = ls.map((l) => {
                if (l.id !== lineId_) return l;
                const fillRate = product ? copy.ratePick(product) : null;
                const nextRate = fillRate != null ? String(fillRate) : l.rate;
                // MRP: auto-fill from product master (in ₹). Preserved if product has no MRP.
                const nextMrp = product?.mrp != null && product.mrp > 0
                    ? String(product.mrp)
                    : l.mrpRupees;
                return reprice({ ...l, product, rate: nextRate, mrpRupees: nextMrp }, prefsRef.current.rateInclTax);
            });
            // Auto-append a blank row when a product is picked on the last line,
            // so the user can keep adding items without clicking "Add Row".
            // Guard: only when a product is set (not cleared) and it's truly the last row.
            if (product && ls[ls.length - 1]?.id === lineId_) {
                return [...updated, newLine()];
            }
            return updated;
        });
        // Cascade GST prefill: resolve effective tax from product → group → org-default,
        // then snapshot onto the line's taxRate. User can override after.
        if (product) {
            axios
                .get<{ gstRate: number | null }>(`/api/inventory/products/${product.id}/resolved-tax`)
                .then(({ data }) => {
                    if (data.gstRate == null) return;
                    const resolvedRate = String(data.gstRate);
                    setLines((ls) => ls.map((l) => {
                        if (l.id !== lineId_) return l;
                        // Only apply if the user hasn't manually typed a rate already.
                        const existing = l.taxRate.trim();
                        if (existing !== "" && existing !== "0") return l;
                        // reprice, not just tax: the discount ₹ was worked out before
                        // GST was known, so in incl mode it must come again from its %.
                        return reprice({ ...l, taxRate: resolvedRate }, prefsRef.current.rateInclTax);
                    }));
                })
                .catch(() => {/* non-fatal — user can set taxRate manually */ });
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps -- stable product handler: reads lines / prefs through refs, never stale state
    }, []);

    // ── Totals ────────────────────────────────────────────────────────────
    const computed = lines.map((l) => calcLine(l, {
        applyDiscount: prefs.lineDiscount,
        applyTax: prefs.lineTax,
        rateInclTax: prefs.rateInclTax,
    }));
    const lineSubtotal = computed.reduce((s, c) => s + c.amount, 0);
    const totalQty = lines.reduce((s, l) => s + (parseFloat(l.quantity) || 0), 0);
    const totalFreeQty = lines.reduce((s, l) => s + (parseFloat(l.freeQty) || 0), 0);
    const totalDisc = computed.reduce((s, c) => s + c.discAmt, 0);
    const totalTax = computed.reduce((s, c) => s + c.taxAmt, 0);
    // Shipping: typed before GST, carried on the bill gross. The rate follows
    // the items (composite supply — the POS rule) until the user picks one.
    const shippingNet = parseFloat(header.shippingAmt) || 0;
    const autoShippingGstRate = prefs.lineTax
        ? resolveShippingGstRate(computed.map((c, i) => ({ value: c.gross, taxRate: parseFloat(lines[i].taxRate) || 0 })))
        : 0;
    const shippingGstRate = header.shippingGstRate !== "" ? (parseFloat(header.shippingGstRate) || 0) : autoShippingGstRate;
    const shipping = shippingGrossFromNet(shippingNet, shippingGstRate);
    const shippingTax = round2(shipping - shippingNet);
    // The offered slabs, plus the bill's own rate when it is none of them (an
    // old bill saved at 3%), so the box never shows a rate it cannot hold.
    const shippingRateOptions: number[] = SHIPPING_GST_RATES.includes(shippingGstRate as typeof SHIPPING_GST_RATES[number])
        ? [...SHIPPING_GST_RATES]
        : [...SHIPPING_GST_RATES, shippingGstRate].sort((a, b) => a - b);
    // Bill-level discount comes off the tax-inclusive bottom line — GST above is
    // charged on the undiscounted value. Deliberate (2026-07-28); see the note in
    // POST /api/inventory/vouchers before changing it.
    const overallDiscount = prefs.overallDiscount ? (parseFloat(header.discountAmt) || 0) : 0;
    const roundOff = enableRoundOff ? (parseFloat(header.roundOff) || 0) : 0;
    // Signed sum of additional GL legs. Positive on a sale-side voucher
    // means body-direction (Cr Income → bill UP); negative means opposite
    // (Dr Expense → bill DOWN). See InvVoucherCharge in inventory.prisma.
    // Each row adds its total — amount + its GST (chargeRowFromTyped).
    const chargeRows = charges.map((c) =>
        chargeRowFromTyped(parseFloat(c.amount) || 0, parseFloat(c.taxRate) || 0, prefs.rateInclTax));
    const chargesNet = chargeRows.reduce((s, r) => s + r.total, 0);
    const saleReturnClawBacks = useMemo(() => {
        if (kind !== "SALE_RETURN" || !parentReturnCtx?.bundleSnapshot?.kits?.length) {
            return { results: [] as ReturnClawBackResult[], netClawBackIncl: 0 };
        }
        const results: ReturnClawBackResult[] = [];
        for (const kit of parentReturnCtx.bundleSnapshot.kits) {
            const origKitLines = parentReturnCtx.origLines.filter((ol) => ol.kitGroupId === kit.kitGroupId);
            if (origKitLines.length === 0) continue;
            const linesWithRet = origKitLines.map((ol) => {
                const retNow = lines
                    .filter((l) => l.product?.id === ol.productId && (l.kitGroupId ?? null) === ol.kitGroupId)
                    .reduce((s, l) => s + (parseFloat(l.quantity) || 0), 0);
                return {
                    retNow,
                    line: {
                        productId: ol.productId,
                        soldQty: ol.soldQty,
                        keptAfterQty: Math.max(0, round2Bundle(ol.soldQty - ol.alreadyReturnedQty - retNow)),
                        taxRate: kit.lines.find((sl) => sl.productId === ol.productId)?.taxRate ?? 0,
                        origBundleDiscountExcl: ol.origBundleDiscountExcl,
                    },
                };
            });
            if (!linesWithRet.some((x) => x.retNow > 0)) continue;
            const res = computeKitReturnClawBack({
                snapshot: kit,
                linesAfterReturn: linesWithRet.map((x) => x.line),
                priorClawBackIncl: parentReturnCtx.priorClawBackByKit[kit.kitGroupId] ?? 0,
            });
            if (Math.abs(res.netAdjustmentIncl) >= 0.005 || res.bundleBroken) {
                results.push(res);
            }
        }
        const netClawBackIncl = round2Bundle(results.reduce((s, r) => s + r.netAdjustmentIncl, 0));
        return { results, netClawBackIncl };
    }, [kind, parentReturnCtx, lines]);

    // Rounded to 2dp — matches the server's calcVoucherTotals so this form's
    // own "does it foot?" check (and the tenders auto-fill below) never
    // drifts a paisa from what /api/inventory/vouchers recomputes and
    // validates against.
    const grandTotal = round2(lineSubtotal - overallDiscount + shipping + roundOff + chargesNet - saleReturnClawBacks.netClawBackIncl);
    // Sum of operator-typed tender rows. `received` (legacy single field)
    // is also tallied so the form keeps working until UI fully migrates.
    const tendersSum = tenders.reduce((s, t) => s + (parseFloat(t.amount) || 0), 0);
    const received = tendersSum > 0 ? tendersSum : (parseFloat(header.received) || 0);
    const balance = grandTotal - received;
    // CASH with no party: nothing can carry a balance, so all of it is still due.
    const walkInMustPay = copy.showPaymentBlock && payMode === "CASH" && !party && balance > 0.005;

    // Auto round-off: when the checkbox is ticked and the user hasn't typed
    // a manual override, derive header.roundOff so Total lands on a whole
    // rupee. `preRound` is the FINAL total — Additional charges included —
    // minus the round-off itself (left out to avoid feedback).
    // Kept while rendering: React re-renders before painting, so the total on
    // screen is never the un-rounded one.
    const preRound = lineSubtotal - overallDiscount + shipping + chargesNet - saleReturnClawBacks.netClawBackIncl;
    const autoRoundOff = Math.round(preRound) - preRound;
    let roundOffIsManual = roundOffManuallyEdited;
    if (savedRoundOffToCheck !== null) {
        roundOffIsManual = Math.abs(autoRoundOff - savedRoundOffToCheck) > 0.005;
        setRoundOffManuallyEdited(roundOffIsManual);
        setSavedRoundOffToCheck(null);
    }
    if (enableRoundOff && !roundOffIsManual) {
        const auto = autoRoundOff;
        // Only write when the result actually changes — this is what ends it.
        const formatted = Math.abs(auto) < 0.005 ? "0" : auto.toFixed(2);
        if (formatted !== header.roundOff) {
            setHeader((h) => ({ ...h, roundOff: formatted }));
        }
    }

    const handleDiscountPctChange = (pct: string) => {
        const p = parseFloat(pct) || 0;
        const amt = (lineSubtotal * p) / 100;
        setHeader((h) => ({ ...h, discountPct: pct, discountAmt: amt > 0 ? amt.toFixed(2) : "" }));
    };
    const handleDiscountAmtChange = (amt: string) => {
        const a = parseFloat(amt) || 0;
        const pct = lineSubtotal > 0 ? (a / lineSubtotal) * 100 : 0;
        setHeader((h) => ({ ...h, discountAmt: amt, discountPct: pct > 0 ? pct.toFixed(2) : "" }));
    };

    // Live profit — revenue must be tax-EXCLUSIVE (cost basis never includes
    // GST), so this reuses `computed[i].gross/discAmt` from calcLine above
    // instead of re-reading l.rate directly. l.rate is the *displayed* rate,
    // which under the "Price incl. tax" preference is GST-inclusive; reading
    // it raw here previously counted the GST portion as profit.
    const lineProfits = lines.map((l, i) => {
        const qty = parseFloat(l.quantity) || 0;
        const cost = l.product?.costPrice ?? 0;
        const revenue = round2(computed[i].gross - computed[i].discAmt);
        const costTotal = round2(qty * cost);
        // A service has no purchase cost to carry, so its whole revenue is
        // margin — which is exactly what a service earns.
        return { id: l.id, name: l.product?.name ?? l.service?.name ?? "—", qty, cost, revenue, profit: round2(revenue - costTotal) };
    });
    const totalLineProfit = round2(lineProfits.reduce((s, p) => s + p.profit, 0));
    const estimatedProfit = round2(totalLineProfit - overallDiscount);
    const margin = grandTotal > 0 ? (estimatedProfit / grandTotal) * 100 : 0;

    const reset = () => {
        setLines([newLine()]);
        setBundleSnapshots({});
        setParentReturnCtx(null);
        setPayMode("CREDIT");
        setParty(null);
        setWalkInName("");
        setWalkInPhone("");
        setPartySnapshot({ balance: 0, address: null });
        // Re-select the till so the picker is ready for the next sale — via the
        // SAME resolver first mount uses, so the operator's remembered "Received
        // In" pick survives save-and-continue. This used to be its own
        // `.find(Cash-in-Hand)`, which ignored the remembered account and reverted
        // to an arbitrary counter till on every save.
        const cash = pickDefaultTenderAccount(cashBankAccounts, LAST_PAYMENT_KEY);
        setPaymentAccount(cash);
        setTenders([newTender(cash)]);
        partyPickerRef.current?.clear();
        partyPickerRef.current?.focus();
        const t = todayIso();   // local calendar day — see the `today` note above
        setHeader({
            date: t, description: "", shippingAmt: "", shippingGstRate: "", roundOff: "", received: "",
            discountPct: "", discountAmt: "",
            creditPeriodDays: "",
            refNumber: "", refDate: "",
        });
        setShowProfit(false);
        setShowDescription(false);
        setEnableRoundOff(true);
        setRoundOffManuallyEdited(false);
        setParentLink(null);
        setShowPricesOnPrint(true);
        // The next bill starts from here — its first press takes a new start.
        markClean();
    };

    const submit = async (andPost = false, andPrint = false) => {
        // CREDIT mode: party is required so the receivable lands on a real ledger.
        // CASH mode: party optional — walk-in name / phone are recorded as free
        //            text on the voucher only, no Person / Account is created.
        if (payMode === "CREDIT" && !party) {
            toast.error("Pick or create a party for a credit sale");
            return;
        }
        const validLines = lines.filter((l) => l.product && parseFloat(l.quantity) > 0);
        const validServiceLines = lines.filter((l) => l.service && parseFloat(l.quantity) > 0);
        const hasValidCharge = charges.some((c) => c.accountId != null && Math.abs(parseFloat(c.amount) || 0) > 0.005);
        if (!validLines.length && !validServiceLines.length && !hasValidCharge) {
            toast.error("Add at least one item, a service, or an additional charge");
            return;
        }
        if (validServiceLines.some((l) => !(parseFloat(l.rate) > 0))) {
            toast.error("Every service line needs a price");
            return;
        }
        if (kind === "SALE_RETURN" && validLines.length > 0 && grandTotal <= 0 && saleReturnClawBacks.netClawBackIncl > 0.005) {
            toast.error("Partial return refused: losing bundle discount leaves net refund ≤ ₹0. Return remaining items in the kit too.");
            return;
        }
        // A walk-in has no account to carry a balance, so a bill going to the
        // books must be paid in full (a draft may wait). Said here in plain
        // words — the server's refusal ("no tender rows…") means nothing to a cashier.
        if (andPost && walkInMustPay) {
            toast.error(`A walk-in bill must be paid in full — ₹${fmt(balance)} is still due. Enter it under "${copy.cashLedgerLabel}".`);
            return;
        }
        if (copy.refLabel && !copy.refOptional) {
            if (!header.refNumber.trim()) {
                toast.error(`${copy.refLabel} is required`);
                return;
            }
            if (!header.refDate) {
                toast.error(`${copy.refDateLabel} is required`);
                return;
            }
        }
        const displayName = payMode === "CREDIT" ? party?.name : (walkInName.trim() || undefined);
        const description = header.description.trim() || copy.narrationFallback(displayName);

        setSaving(true);
        try {
            // Purchase hides the Invoice Date input; the Bill Date (refDate)
            // is the user-facing date and drives voucher.date on save.
            // Falls back to today's date if neither is set.
            const voucherDate = copy.showVoucherDate
                ? header.date
                : (header.refDate || header.date);
            const payload = {
                type: kind,
                branchId: activeBranchId ?? undefined,
                date: voucherDate,
                description,
                partyName: payMode === "CREDIT" ? (party?.name || undefined)
                    : (walkInName.trim() || undefined),
                partyPhone: payMode === "CREDIT" ? (party?.phone || undefined)
                    : (walkInPhone.trim() || undefined),
                // partyType / partyId only carried in CREDIT mode — CASH stays
                // free-text so the ledger isn't accidentally cluttered.
                partyType: payMode === "CREDIT" ? party?.kind : undefined,
                partyId: payMode === "CREDIT" ? party?.id : undefined,
                ...(copy.showPaymentTerms && payMode === "CREDIT" ? {
                    creditPeriodDays: header.creditPeriodDays ? Number(header.creditPeriodDays) : undefined,
                } : {}),
                // Bill / original-invoice ref (only rendered for kinds with refLabel
                // — Purchase, Sale Return, Purchase Return).
                ...(copy.refLabel ? {
                    refNumber: header.refNumber.trim() || undefined,
                    refDate: header.refDate || undefined,
                } : {}),
                // Parent voucher link (GRN→PO, Challan→SO, Rejection→Sale/GRN).
                ...(parentLink ? { refVoucherId: parentLink.id } : {}),
                // Challan-only print toggle.
                ...(copy.showShowPricesToggle ? { showPrices: showPricesOnPrint } : {}),
                shippingAmt: shipping,
                shippingGstRate,
                roundOff,
                roundOffOn: enableRoundOff,
                discountPct: prefs.overallDiscount ? (parseFloat(header.discountPct) || 0) : 0,
                discountAmt: overallDiscount,
                lines: validLines.map((l) => {
                    const rawRate = parseFloat(l.rate) || 0;
                    const tRate = prefs.lineTax ? (parseFloat(l.taxRate) || 0) : 0;
                    // DB always stores the exclusive rate. When the form is in
                    // tax-inclusive mode, back-calculate before saving.
                    const exclusiveRate = prefs.rateInclTax && tRate > 0
                        ? rawRate / (1 + tRate / 100)
                        : rawRate;
                    // MRP in paise — only sent when the user has entered a value.
                    const mrpPaiseVal = l.mrpRupees.trim()
                        ? Math.round((parseFloat(l.mrpRupees) || 0) * 100)
                        : undefined;
                    const totalLineDisc = parseFloat(l.discountAmt) || 0;
                    const bundleDiscVal = l.bundleDiscountAmt ?? 0;
                    const manualDisc = bundleDiscVal > 0 ? Math.max(0, round2Bundle(totalLineDisc - bundleDiscVal)) : totalLineDisc;
                    const validKit = kind === "SALE_RETURN"
                        ? !!l.kitGroupId
                        : !!l.kitGroupId && !!bundleKitStatus.get(l.kitGroupId)?.isValid;
                    return {
                        productId: l.product!.id,
                        note: prefs.lineDescription ? cleanLineNote(l.description) : null,
                        quantity: parseFloat(l.quantity) || 1,
                        freeQty: prefs.freeQty ? (parseFloat(l.freeQty) || 0) : 0,
                        rate: exclusiveRate,
                        mrpPaise: mrpPaiseVal,
                        discountPct: prefs.lineDiscount ? (parseFloat(l.discountPct) || 0) : 0,
                        discountAmt: prefs.lineDiscount ? manualDisc : 0,
                        ...(kind === "SALE_RETURN" && validKit ? { bundleDiscountAmt: bundleDiscVal } : {}),
                        kitGroupId: validKit ? l.kitGroupId : null,
                        bundleId: validKit ? (l.bundleId ?? null) : null,
                        bundleName: validKit ? (l.bundleName ?? null) : null,
                        taxRate: tRate,
                    };
                }),
                bundleSnapshotJson: (() => {
                    if (kind === "SALE_RETURN") return null;
                    const validKits = Object.values(bundleSnapshots).filter((k) => bundleKitStatus.get(k.kitGroupId)?.isValid);
                    return validKits.length > 0 ? ({ version: 1, kits: validKits } satisfies VoucherBundleSnapshotDoc) : null;
                })(),
                // Service lines. The server re-resolves the ledger and the GST
                // rate from the catalogue and turns each one into a tax-bearing
                // charge, credited on a sale and debited on a purchase. Only the
                // id and the qty × EXCLUSIVE rate travel from here — same
                // back-calculation the item lines above make, so a price typed
                // in the inclusive column reaches the server pre-tax.
                // Sent even when EMPTY, and so are the charges below. The edit
                // route reads a missing array as "leave the stored rows alone",
                // so a conditional spread would quietly resurrect the very
                // service (or charge) the operator just deleted from the form.
                services: validServiceLines.map((l) => {
                    const rawRate = parseFloat(l.rate) || 0;
                    const tRate = prefs.lineTax ? (parseFloat(l.taxRate) || 0) : 0;
                    const exclusiveRate = prefs.rateInclTax && tRate > 0
                        ? rawRate / (1 + tRate / 100)
                        : rawRate;
                    return {
                        serviceId: l.service!.id,
                        quantity: parseFloat(l.quantity) || 1,
                        unitPrice: exclusiveRate,
                        ...(l.description.trim() ? { description: l.description.trim() } : {}),
                    };
                }),
                // Additional GL legs (Layer 7e). The signed amount carries
                // direction — postInvVoucherToGl uses positive = body
                // direction (Cr on sale / Dr on purchase), negative = the
                // opposite side with |amount|. Empty / invalid rows are
                // filtered before send.
                charges: charges
                    .filter((c) => c.accountId != null && Math.abs(parseFloat(c.amount) || 0) > 0.005)
                    .map((c) => {
                        // Sent as typed with its rate (and whether it is the
                        // total); the server splits it with the same function
                        // this form shows (withChargeGst → chargeRowFromTyped).
                        const rate = parseFloat(c.taxRate) || 0;
                        return {
                            accountId: c.accountId as number,
                            amount: parseFloat(c.amount),
                            ...(rate > 0 ? { taxRate: rate, taxIncluded: prefs.rateInclTax } : {}),
                            ...(c.description.trim() ? { description: c.description.trim() } : {}),
                        };
                    }),
                // Multi-tender payload (Layer 7d). Built from the operator-
                // typed rows plus an auto-appended Customer-AR row for any
                // unsettled balance (only when a party is picked — walk-in
                // CASH-mode vouchers must be fully tendered with explicit
                // cash/bank rows). Sum must equal totalAmount; the API
                // validates and rejects mismatches.
                ...(() => {
                    type TenderPayload = {
                        accountId: number;
                        amount: number;
                        method?: "CASH" | "BANK_TRANSFER" | "CARD" | "CHEQUE" | "MOBILE_PAYMENT" | "OTHER";
                        reference?: string;
                    };
                    const rows: TenderPayload[] = [];
                    for (const t of tenders) {
                        const amt = parseFloat(t.amount) || 0;
                        if (!t.accountId || amt <= 0) continue;
                        rows.push({
                            accountId: t.accountId,
                            amount: amt,
                            ...(t.method ? { method: t.method } : {}),
                            ...(t.reference.trim() ? { reference: t.reference.trim() } : {}),
                        });
                    }
                    const partyAccountId = party?.accountId ?? null;
                    const settledSoFar = rows.reduce((s, r) => s + r.amount, 0);
                    const arRemainder = grandTotal - settledSoFar;
                    if (arRemainder > 0.005 && partyAccountId != null) {
                        // Auto-fill AR balance row — every Dr on the JE is
                        // backed by an explicit tender row.
                        rows.push({ accountId: partyAccountId, amount: arRemainder });
                    }
                    return rows.length > 0 ? { tenders: rows } : {};
                })(),
            };

            // Edit mode → PATCH the same voucher in place; create mode → POST.
            // The server's PATCH handles both DRAFT (simple update) and POSTED
            // (reverse + apply + re-post in a single transaction) so the
            // reference number is preserved across edits. Save & Print / Save
            // only need the explicit POST /post step when the voucher was a
            // DRAFT (or a fresh create) — POSTED-on-arrival edits are already
            // re-posted atomically by PATCH.
            let savedId: number;
            const skipExplicitPost = isEditing && editingWasPosted;
            if (isEditing && editVoucherId != null) {
                await axios.patch(`/api/inventory/vouchers/${editVoucherId}`, payload);
                savedId = editVoucherId;
                // A DRAFT being edited still needs the explicit post step; a voucher
                // that arrived POSTED was already re-posted atomically by the PATCH.
                if (andPost && !skipExplicitPost) {
                    await axios.post(`/api/inventory/vouchers/${savedId}/post`);
                }
            } else {
                // Save AND post in ONE request. This used to be two — create the
                // draft, wait for its id, then call /[id]/post — which on a counter
                // that relays writes to the office meant paying the round trip to
                // the office twice for what the cashier sees as one button.
                const res = await axios.post<{ id: number }>(
                    "/api/inventory/vouchers",
                    { ...payload, post: andPost && !skipExplicitPost },
                );
                savedId = res.data.id;
            }

            toast.success(andPost ? copy.successPostedMsg : copy.successDraftMsg);
            if (andPrint) {
                // Thermal auto-fire (like POS) or the browser print page, per the
                // Thermal toggle. The generic /receipt/voucher route resolves the
                // correct per-kind template from the saved voucher itself.
                void printVoucherAfterSave("inv", savedId, { thermal });
            }

            if (isEditing) {
                // Edit done — leave the form and let the user verify the row
                // updated wherever they came from.
                router.push(itemLedgerOrHome);
                return;
            }

            // Reset for the next transaction instead of navigating away —
            // the cashier can punch in the next sale without leaving /sale.
            // Cancel / Close X are the explicit exits to the list page.
            reset();
            // Re-fetch the invoice-number preview so the next sale shows
            // the freshly-incremented reference (otherwise nextRef would
            // stay stale until the next page mount).
            axios.get<{ reference: string }>(`/api/inventory/vouchers/next-ref?type=${copy.nextRefType}`)
                .then((r) => setNextRef(r.data.reference))
                .catch(() => { /* keep last value */ });
            router.refresh();
        } catch (err: unknown) {
            // Refused for want of credit — the server sends the figures it
            // refused on. Offer to raise the limit here and run the save again,
            // rather than making the salesman leave a filled-in bill to go and
            // edit the customer. A walk-in refusal carries no figures (no limit
            // can fix it), so it falls through to the plain message.
            const detail = creditLimitDetailOf(err);
            if (detail) {
                setCreditBlock({ detail, retry: () => { void submit(andPost, andPrint); } });
            } else {
                toast.error(extractApiError(err, "Save failed"));
            }
        } finally {
            setSaving(false);
        }
    };

    const cell = "bg-background border border-input outline-none text-sm text-right w-full h-7 rounded px-1.5 tabular-nums focus:border-ring focus:ring-1 focus:ring-ring/40";

    // Tally-style keyboard nav: Enter advances focus through input/select
    // tour; Ctrl+Enter / Ctrl+A trigger primary Save (full post).
    const { containerRef, onKeyDown: onFormKeyDown } = useFormKeyboardNav({
        onSave: () => { void submit(true); },
    });

    return (
        <div
            ref={containerRef}
            onKeyDown={onFormKeyDown}
            {...startProps}
            className="flex flex-col flex-1 min-h-0 bg-background"
        >
            {/* Breadcrumb bar */}
            <VoucherTopBar
                title={copy.title}
                onClose={handleClose}
                editingRef={isEditing && editingRef ? editingRef : undefined}
                postedWarning={isEditing && editingWasPosted}
                leftExtras={<>
                    {copy.showPaymentBlock && (
                        <div className="flex rounded-md border border-border overflow-hidden text-xs font-semibold">
                            {(["CASH", "CREDIT"] as const).map((m) => (
                                <button
                                    key={m}
                                    type="button"
                                    onClick={() => setPayMode(m)}
                                    className={`px-3 py-1 transition-colors ${payMode === m
                                        ? "bg-primary text-primary-foreground"
                                        : "bg-card text-muted-foreground hover:bg-muted"
                                        }`}
                                >
                                    {m}
                                </button>
                            ))}
                        </div>
                    )}
                    <Button
                        variant="outline"
                        size="sm"
                        onClick={() => window.open(window.location.pathname, "_blank", "noopener")}
                        title={copy.closeRouteLabel}
                        className="gap-1.5 text-muted-foreground hover:text-foreground"
                    >
                        <CopyPlus size={14} /> {copy.newButtonLabel}
                    </Button>
                </>}
            />

            {/* One page-wide ScrollArea wraps the form header, the item table
                and the totals footer so they scroll together — the title bar
                above and the action bar below stay pinned. Matches the
                reference Vyapar-style invoice page. */}
            <ScrollArea className="flex-1 min-h-0">

                {/* ── Form header: party (left) + invoice meta (right) ──────── */}
                <section className="border-b border-border bg-card px-6 py-4 grid grid-cols-[1fr_auto] gap-12">
                    {/* Left: party picker / walk-in inputs — depends on payMode.
                    CREDIT requires a ledgered party (Sundry Debtors); CASH
                    accepts a free-text name + phone for the printed receipt
                    without touching the Person / Account tables. */}
                    <div className="max-w-xl">
                        {payMode === "CREDIT" ? (
                            <>
                                <label className="text-[11px] uppercase tracking-wide text-muted-foreground font-medium">
                                    Party <span className="text-destructive">*</span>
                                </label>
                                <div className="mt-1">
                                    <PartySearchAndCreate
                                        ref={partyPickerRef}
                                        onPicked={setParty}
                                        locked={!!party}
                                        placeholder={copy.partyPlaceholder}
                                        partyGroup={copy.party}
                                        allowIncludeOther
                                        defaultToCompany={copy.party === "Sundry Creditors"}
                                    />
                                </div>
                                {/* Picked-party compact info card — name, mobile, outstanding,
                                address. Address truncates with ellipsis to fit the area. */}
                                {party && (
                                    <div className="mt-2 rounded-md border border-border bg-muted/30 px-3 py-2 text-xs grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 max-w-full">
                                        <div className="font-medium truncate">{party.name}</div>
                                        <button
                                            type="button"
                                            onClick={() => { setParty(null); partyPickerRef.current?.clear(); partyPickerRef.current?.focus(); }}
                                            className="text-muted-foreground hover:text-foreground shrink-0 underline-offset-2 hover:underline"
                                            title="Clear party"
                                        >
                                            Clear &times;
                                        </button>
                                        <div className="text-muted-foreground tabular-nums truncate">
                                            {party.phone || "—"}
                                        </div>
                                        <div className={`tabular-nums font-semibold text-right shrink-0 ${partySnapshot.balance > 0 ? "text-destructive" : partySnapshot.balance < 0 ? "text-green-600" : "text-muted-foreground"}`}>
                                            {partySnapshot.balance !== 0
                                                ? `${partySnapshot.balance > 0 ? "Due" : "Credit"} ₹${fmt(Math.abs(partySnapshot.balance))}`
                                                : "No balance"}
                                        </div>
                                        {partySnapshot.address && (
                                            <div className="col-span-2 text-muted-foreground truncate" title={partySnapshot.address}>
                                                {partySnapshot.address}
                                            </div>
                                        )}
                                    </div>
                                )}
                            </>
                        ) : (
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="text-[11px] uppercase tracking-wide text-muted-foreground font-medium">
                                        Customer name <span className="text-muted-foreground/60 normal-case">(optional)</span>
                                    </label>
                                    <Input
                                        value={walkInName}
                                        onChange={(e) => setWalkInName(e.target.value)}
                                        placeholder="Walk-in"
                                        className="h-9 mt-1"
                                    />
                                </div>
                                <div>
                                    <label className="text-[11px] uppercase tracking-wide text-muted-foreground font-medium">
                                        Mobile <span className="text-muted-foreground/60 normal-case">(optional)</span>
                                    </label>
                                    <Input
                                        value={walkInPhone}
                                        onChange={(e) => setWalkInPhone(e.target.value)}
                                        placeholder="—"
                                        inputMode="tel"
                                        className="h-9 mt-1 tabular-nums"
                                    />
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Right: invoice meta — label / value grid */}
                    <div className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm min-w-85 items-center">
                        {copy.showVoucherRef && (
                            <>
                                <label className="text-xs text-muted-foreground text-right">{copy.voucherRefLabel}</label>
                                {isEditing ? (
                                    <div className="border-0 outline-none focus:bg-accent/40 rounded px-2 py-1.5 text-sm font-mono tabular-nums w-44 bg-muted/50">
                                        {editingRef || (editLoading ? "Loading…" : "—")}
                                    </div>
                                ) : (
                                    <div className="font-mono text-xs tabular-nums px-2 py-1.5 rounded-md bg-muted/40 border border-border min-h-9 flex items-center">
                                        {nextRef || "Generating…"}
                                    </div>
                                )}
                            </>
                        )}

                        {copy.showVoucherDate && (
                            <>
                                <label className="text-xs text-muted-foreground text-right">{copy.voucherDateLabel}</label>
                                <TallyDateInput
                                    value={header.date}
                                    onValueChange={(iso) => setHeader((h) => ({ ...h, date: iso }))}
                                    className="h-9 text-xs"
                                    tabIndex={-1}
                                />
                            </>
                        )}

                        {/* Bill / Original-Invoice reference — Purchase has the
                            supplier's bill number; Sale Return / Purchase Return
                            point back to the original invoice / bill being
                            returned against. SALE skips this field entirely. */}
                        {copy.refLabel && (
                            <>
                                <label className="text-xs text-muted-foreground text-right">
                                    {copy.refLabel}{!copy.refOptional && <span className="text-destructive"> *</span>}
                                </label>
                                <Input
                                    value={header.refNumber}
                                    onChange={(e) => setHeader((h) => ({ ...h, refNumber: e.target.value }))}
                                    placeholder="—"
                                    className="h-9 text-xs"
                                />
                                <label className="text-xs text-muted-foreground text-right">
                                    {copy.refDateLabel}{!copy.refOptional && <span className="text-destructive"> *</span>}
                                </label>
                                <TallyDateInput
                                    value={header.refDate}
                                    onValueChange={(iso) => setHeader((h) => ({ ...h, refDate: iso }))}
                                    className="h-9 text-xs"
                                />
                            </>
                        )}

                        {copy.showPaymentTerms && payMode === "CREDIT" && (
                            <>
                                <label className="text-xs text-muted-foreground text-right">Credit Period (days)</label>
                                <Input
                                    type="text"
                                    className="h-9 text-xs w-24"
                                    placeholder="e.g. 30"
                                    value={header.creditPeriodDays}
                                    onChange={(e) => setHeader((h) => ({ ...h, creditPeriodDays: e.target.value.replace(/\D/g, "") }))}
                                    tabIndex={-1}
                                />
                            </>
                        )}
                    </div>
                </section>

                {/* ── Item table ───────────────────────────────────────────── */}
                <div className="overflow-x-auto">
                    <table className="w-full text-sm border-collapse">
                        <thead className="sticky top-0 z-20 bg-[color-mix(in_oklab,var(--muted)_85%,var(--background))] border-b-2 border-border text-xs font-semibold text-foreground">
                            <tr>
                                <th rowSpan={2} className="w-8 px-1 py-2 text-center font-medium align-bottom">
                                    <ScanLine size={13} className="text-muted-foreground mx-auto" />
                                </th>
                                <th rowSpan={2} className="px-2 py-2 text-left font-medium min-w-45 align-bottom">ITEM</th>
                                {prefs.lineDescription && (
                                    <th rowSpan={2} className="px-1 py-2 text-left font-medium w-52 align-bottom">
                                        <span className="hidden sm:inline">Note</span>
                                    </th>
                                )}
                                {prefs.mrpHint && (
                                    <th rowSpan={2} className="px-1 py-2 text-right font-medium w-16 align-bottom">MRP</th>
                                )}
                                <th rowSpan={2} className="px-1 py-2 text-right font-medium w-14 align-bottom">QTY</th>
                                {prefs.freeQty && (
                                    <th rowSpan={2} className="px-1 py-2 text-right font-medium w-14 align-bottom" title="Free / complimentary quantity">FREE</th>
                                )}
                                <th rowSpan={2} className="px-1 py-2 text-center font-medium w-10 text-muted-foreground align-bottom">UNIT</th>
                                <th rowSpan={2} className="px-2 py-2 text-right font-medium w-20 align-bottom">
                                    {/* Toggle: price column treats entered rate as excl. or incl. tax */}
                                    <button
                                        type="button"
                                        tabIndex={-1}
                                        title={prefs.rateInclTax ? "Prices are entered inclusive of tax — click to switch to exclusive" : "Prices are entered exclusive of tax — click to switch to inclusive"}
                                        onClick={() => toggleRateInclTax()}
                                        className={`text-[10px] leading-tight font-semibold uppercase tracking-wide px-1 py-0.5 rounded transition-colors ${prefs.rateInclTax ? "bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300" : "hover:bg-muted text-muted-foreground"}`}
                                    >
                                        PRICE<br />{prefs.rateInclTax ? "(incl)" : "(excl)"}
                                    </button>
                                </th>
                                {prefs.lineDiscount && (
                                    <th colSpan={2} className="px-1 pt-2 pb-0 text-center font-medium border-l border-border/40">DISCOUNT</th>
                                )}
                                {prefs.lineTax && (
                                    <th colSpan={2} className="px-1 pt-2 pb-0 text-center font-medium border-l border-border/40">TAX</th>
                                )}
                                <th rowSpan={2} className="px-2 py-2 text-right font-medium w-24 align-bottom border-l border-border/40">AMOUNT</th>
                                <th rowSpan={2} className="w-10 px-1 py-2 text-right align-bottom">
                                    <DropdownMenu>
                                        <DropdownMenuTrigger asChild>
                                            <Button variant="ghost" size="icon-xs" tabIndex={-1} className="text-muted-foreground hover:text-foreground" title="Column settings">
                                                <Settings2 size={13} />
                                            </Button>
                                        </DropdownMenuTrigger>
                                        <DropdownMenuContent align="end" className="w-56">
                                            <DropdownMenuLabel className="text-xs">Show columns</DropdownMenuLabel>
                                            <DropdownMenuCheckboxItem checked={prefs.freeQty} onCheckedChange={() => togglePref("freeQty")}>Free Qty</DropdownMenuCheckboxItem>
                                            <DropdownMenuCheckboxItem checked={prefs.lineDiscount} onCheckedChange={() => togglePref("lineDiscount")}>Discount</DropdownMenuCheckboxItem>
                                            <DropdownMenuCheckboxItem checked={prefs.lineTax} onCheckedChange={() => togglePref("lineTax")}>Tax</DropdownMenuCheckboxItem>
                                            <DropdownMenuSeparator />
                                            <DropdownMenuLabel className="text-xs">Per-line extras</DropdownMenuLabel>
                                            <DropdownMenuCheckboxItem checked={prefs.mrpHint} onCheckedChange={() => togglePref("mrpHint")}>MRP column</DropdownMenuCheckboxItem>
                                            <DropdownMenuCheckboxItem checked={prefs.lineDescription} onCheckedChange={() => togglePref("lineDescription")}>Description (note)</DropdownMenuCheckboxItem>
                                            <DropdownMenuSeparator />
                                            <DropdownMenuLabel className="text-xs">Price entry</DropdownMenuLabel>
                                            <DropdownMenuCheckboxItem checked={prefs.rateInclTax} onCheckedChange={() => toggleRateInclTax()}>Price includes tax (GST-inclusive)</DropdownMenuCheckboxItem>
                                            <DropdownMenuSeparator />
                                            <DropdownMenuLabel className="text-xs">Footer fields</DropdownMenuLabel>
                                            <DropdownMenuCheckboxItem checked={prefs.overallDiscount} onCheckedChange={() => togglePref("overallDiscount")}>Overall Discount</DropdownMenuCheckboxItem>
                                        </DropdownMenuContent>
                                    </DropdownMenu>
                                </th>
                            </tr>
                            {(prefs.lineDiscount || prefs.lineTax) && (
                                <tr className="text-[11px] uppercase tracking-wide text-muted-foreground">
                                    {prefs.lineDiscount && (
                                        <>
                                            <th className="px-1 pb-1 text-right font-medium w-12 border-l border-border/40">%</th>
                                            <th className="px-1 pb-1 text-right font-medium w-16">AMT</th>
                                        </>
                                    )}
                                    {prefs.lineTax && (
                                        <>
                                            <th className="px-1 pb-1 text-right font-medium w-12 border-l border-border/40">%</th>
                                            <th className="px-1 pb-1 text-right font-medium w-16">AMT</th>
                                        </>
                                    )}
                                </tr>
                            )}
                        </thead>
                        <tbody>
                            {lines.map((line, i) => {
                                const c = computed[i];
                                const mrp = line.product?.mrp;
                                return (
                                    <Fragment key={line.id}>
                                        <tr
                                            {...lineRowProps(line.id)}
                                            className={`border-b border-border group ${gridRowClass({
                                                active: isActiveLine(line.id),
                                                odd: i % 2 === 1,
                                            })}`}
                                        >
                                            <td className="px-1 py-1 text-muted-foreground text-xs">
                                                {/* Row number + delete button on the LEFT — Vyapar layout.
                                                    Delete only shows on group-hover so the column stays narrow
                                                    when not in use; click is always available though. */}
                                                <div className="flex items-center justify-center gap-0.5">
                                                    <span className="tabular-nums w-4 text-center">{i + 1}</span>
                                                    {lines.length > 1 ? (
                                                        <Button
                                                            variant="ghost"
                                                            size="icon-xs"
                                                            className="text-destructive/40 hover:text-destructive opacity-0 group-hover:opacity-100 transition-opacity h-4 w-4"
                                                            onClick={() => removeLine(line.id)}
                                                            title="Delete row"
                                                        >
                                                            <Trash2 size={10} />
                                                        </Button>
                                                    ) : (
                                                        <span className="w-4" />
                                                    )}
                                                </div>
                                            </td>
                                            <td className="px-2 py-1">
                                                {/* A service is not searchable stock — it is the catalogue
                                                    row the operator picked from "Add service", so the cell
                                                    names it instead of offering the item box. Everything to
                                                    the right of here (qty, price, GST, amount) behaves
                                                    exactly as it does on a product line. */}
                                                {line.service ? (
                                                    <span className="inline-flex items-center gap-1.5 rounded border border-sky-300/50 bg-sky-50/50 px-1.5 py-1 text-xs text-sky-800 dark:border-sky-500/30 dark:bg-sky-950/20 dark:text-sky-300">
                                                        <Wrench size={11} className="shrink-0" />
                                                        <span className="truncate">{line.service.name}</span>
                                                    </span>
                                                ) : (
                                                    <div>
                                                        <InvProductCombobox
                                                            value={line.product?.id ?? null}
                                                            onChange={(p) => handleProductSelect(line.id, p)}
                                                            className="h-7 flex items-center rounded border border-input bg-background px-2 focus-within:border-ring focus-within:ring-1 focus-within:ring-ring/40"
                                                            clearNonce={clearedRow?.id === line.id ? clearedRow.n : 0}
                                                            autoFocus={(i === 0 && !line.product) || line.id === lastFocusRowId}
                                                        />
                                                        {line.kitGroupId && (() => {
                                                            const st = bundleKitStatus.get(line.kitGroupId);
                                                            if (st?.isValid) {
                                                                return (
                                                                    <div className="mt-0.5 flex items-center gap-1 text-[10px] text-emerald-700 dark:text-emerald-300">
                                                                        <Boxes size={10} />
                                                                        <span>{line.bundleName || "Bundle"}{(line.bundleDiscountAmt ?? 0) > 0 ? ` · -₹${line.bundleDiscountAmt!.toFixed(2)} pre-tax` : ""}</span>
                                                                    </div>
                                                                );
                                                            }
                                                            if (st && !st.isValid) {
                                                                return (
                                                                    <div className="mt-0.5 text-[10px] text-amber-700 dark:text-amber-300">
                                                                        Bundle rule broken ({st.reason}) — ordinary price
                                                                    </div>
                                                                );
                                                            }
                                                            return null;
                                                        })()}
                                                    </div>
                                                )}
                                            </td>
                                            {prefs.lineDescription && (
                                                <td className="px-1 py-1">
                                                    {/* Desktop: note sits open next to the item, out of tab order
                                                        so rapid Item→Qty→Price entry doesn't stop here. */}
                                                    <Input
                                                        value={line.description}
                                                        onChange={(e) => updateLine(line.id, { description: e.target.value })}
                                                        placeholder="Note"
                                                        tabIndex={-1}
                                                        className="hidden sm:block h-7 text-xs bg-background"
                                                    />
                                                    {/* Small screen: unchanged toggle behaviour, just moved up front. */}
                                                    <Button
                                                        variant="ghost" size="icon-xs"
                                                        className={`sm:hidden ${line.showDescription ? "text-primary" : "text-muted-foreground/60 hover:text-foreground"}`}
                                                        onClick={() => updateLine(line.id, { showDescription: !line.showDescription })}
                                                        title="Toggle note"
                                                    >
                                                        <StickyNote size={12} />
                                                    </Button>
                                                </td>
                                            )}
                                            {prefs.mrpHint && (
                                                <td className="px-1 py-1 text-right text-xs tabular-nums">
                                                    {/* PURCHASE: editable MRP so the product master stays current.
                                                        Other kinds: read-only hint from the product lookup. */}
                                                    {kind === "PURCHASE" && !line.service ? (
                                                        <input
                                                            type="text"
                                                            inputMode="decimal"
                                                            value={line.mrpRupees}
                                                            onChange={(e) => updateLine(line.id, { mrpRupees: parseDecimalInput(e.target.value) })}
                                                            placeholder="—"
                                                            className={cell}
                                                            tabIndex={-1}
                                                        />
                                                    ) : (
                                                        <span className="text-muted-foreground">
                                                            {line.mrpRupees || (mrp != null && mrp > 0 ? fmt(mrp) : "")}
                                                        </span>
                                                    )}
                                                </td>
                                            )}
                                            <td className="px-1 py-1">
                                                <input
                                                    type="text"
                                                    inputMode="decimal"
                                                    value={line.quantity}
                                                    onChange={(e) => setLineQtyOrRate(line.id, { quantity: parseDecimalInput(e.target.value) })}
                                                    className={cell}
                                                />
                                            </td>
                                            {prefs.freeQty && (
                                                <td className="px-1 py-1">
                                                    {line.service ? (
                                                        <span className="block text-center text-xs text-muted-foreground">—</span>
                                                    ) : (
                                                        <input
                                                            type="text"
                                                            inputMode="decimal"
                                                            value={line.freeQty}
                                                            onChange={(e) => updateLine(line.id, { freeQty: parseDecimalInput(e.target.value) })}
                                                            className={cell}
                                                            tabIndex={-1}
                                                        />
                                                    )}
                                                </td>
                                            )}
                                            <td className="px-1 py-1 text-center text-xs text-muted-foreground">
                                                {line.product?.unitCode ?? "—"}
                                            </td>
                                            <td className="px-2 py-1">
                                                <input
                                                    type="text"
                                                    inputMode="decimal"
                                                    value={line.rate}
                                                    onChange={(e) => setLineQtyOrRate(line.id, { rate: parseDecimalInput(e.target.value) })}
                                                    className={cell}
                                                />
                                            </td>
                                            {prefs.lineDiscount && (
                                                <>
                                                    <td className="px-1 py-1 border-l border-border/40">
                                                        <input
                                                            type="text"
                                                            inputMode="decimal"
                                                            value={line.discountPct}
                                                            onChange={(e) => setLineDiscountPct(line.id, parseDecimalInput(e.target.value))}
                                                            className={cell}
                                                        />
                                                    </td>
                                                    <td className="px-1 py-1">
                                                        <input
                                                            type="text"
                                                            inputMode="decimal"
                                                            value={line.discountAmt}
                                                            onChange={(e) => setLineDiscountAmt(line.id, parseDecimalInput(e.target.value))}
                                                            className={cell}
                                                            tabIndex={-1}
                                                        />
                                                    </td>
                                                </>
                                            )}
                                            {prefs.lineTax && (
                                                <>
                                                    <td className="px-1 py-1 border-l border-border/40">
                                                        <input
                                                            type="text"
                                                            inputMode="decimal"
                                                            value={line.taxRate}
                                                            onChange={(e) => setLineTaxRate(line.id, parseDecimalInput(e.target.value))}
                                                            className={cell}
                                                            tabIndex={line.taxRate ? -1 : 0}
                                                        />
                                                    </td>
                                                    <td className="px-1 py-1">
                                                        <input
                                                            type="text"
                                                            inputMode="decimal"
                                                            value={line.taxAmount}
                                                            onChange={(e) => setLineTaxAmount(line.id, parseDecimalInput(e.target.value))}
                                                            className={cell}
                                                            tabIndex={-1}
                                                        />
                                                    </td>
                                                </>
                                            )}
                                            <td className="px-2 py-1 border-l border-border/40">
                                                <input
                                                    type="text"
                                                    inputMode="decimal"
                                                    value={line.amountInput !== "" ? line.amountInput : (c.amount > 0 ? c.amount.toFixed(2) : "")}
                                                    onFocus={(e) => {
                                                        updateLine(line.id, { amountInput: c.amount > 0 ? c.amount.toFixed(2) : "" });
                                                        e.target.select();
                                                    }}
                                                    onChange={(e) => setLineAmount(line.id, parseDecimalInput(e.target.value))}
                                                    onBlur={() => updateLine(line.id, { amountInput: "" })}
                                                    onKeyDown={(e) => {
                                                        // Tally-style rapid entry: Enter on the LAST row's Amount
                                                        // spawns a new line and focuses its Item picker. stopPropagation
                                                        // keeps the form-level Enter→next-focusable from also advancing
                                                        // into the footer (Discount/Shipping/Received) before the new
                                                        // row mounts.
                                                        if (e.key === "Enter" && i === lines.length - 1) {
                                                            e.preventDefault();
                                                            e.stopPropagation();
                                                            addLine();
                                                        }
                                                    }}
                                                    className={`${cell} text-right font-mono font-medium`}
                                                />
                                            </td>
                                            <td className="px-1 py-1 text-center" />
                                        </tr>
                                        {prefs.lineDescription && line.showDescription && (
                                            <tr className="border-b border-border/50 bg-muted/10 sm:hidden">
                                                <td />
                                                <td colSpan={15} className="px-3 py-1.5">
                                                    <Input
                                                        value={line.description}
                                                        onChange={(e) => updateLine(line.id, { description: e.target.value })}
                                                        placeholder="Note / description for this line (printed on invoice)"
                                                        className="h-7 text-xs"
                                                    />
                                                </td>
                                            </tr>
                                        )}
                                    </Fragment>
                                );
                            })}
                            <tr>
                                <td colSpan={15} className="px-5 py-2 border-b border-border/50">
                                    <div className="flex items-center gap-2">
                                        <Button variant="ghost" size="sm" className="text-primary h-auto py-1 text-xs" onClick={addLine}>
                                            <Plus size={12} className="mr-1" /> Add Row
                                        </Button>
                                        {/* Services have no barcode and no stock, so they are picked
                                            by name from the catalogue instead of the item box — the
                                            same list, and the same button, as the POS cart. */}
                                        {canCarryServices && (
                                            <div className="relative">
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="sm"
                                                    tabIndex={-1}
                                                    onClick={(e) => toggleServiceMenu(e.currentTarget)}
                                                    className="h-auto gap-1 border border-sky-300/50 bg-sky-50/50 px-1.5 py-1 text-xs text-sky-700 hover:bg-sky-100/70 dark:border-sky-500/30 dark:bg-sky-950/20 dark:text-sky-300 dark:hover:bg-sky-950/40"
                                                >
                                                    <Wrench size={12} /> Add service
                                                </Button>
                                                {serviceMenuPos && (
                                                    <>
                                                        <div className="fixed inset-0 z-40" onClick={closeServiceMenu} />
                                                        <ul
                                                            style={{ left: serviceMenuPos.left, top: serviceMenuPos.top, bottom: serviceMenuPos.bottom, maxHeight: serviceMenuPos.maxHeight }}
                                                            className="fixed z-50 w-[420px] max-w-[calc(100vw-16px)] overflow-y-auto rounded-md border border-border bg-popover shadow-lg"
                                                        >
                                                            {allServices.length === 0 ? (
                                                                <li className="px-3 py-2 text-xs text-muted-foreground">
                                                                    No services yet — add them in Settings → Services.
                                                                </li>
                                                            ) : allServices.map((svc) => (
                                                                <li key={svc.id}>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => { addServiceLine(svc); closeServiceMenu(); }}
                                                                        className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted"
                                                                    >
                                                                        <Wrench size={12} className="shrink-0 text-sky-600 dark:text-sky-400" />
                                                                        <span className="flex-1 truncate">{svc.name}</span>
                                                                        <span className="text-[10px] uppercase tracking-wide text-muted-foreground">{svc.taxRate > 0 ? `GST ${svc.taxRate}%` : "No tax"}</span>
                                                                        <span className="w-14 text-right text-xs text-muted-foreground">
                                                                            {svc.defaultPricePaise != null ? formatInrLoose(svc.defaultPricePaise / 100) : "—"}
                                                                        </span>
                                                                    </button>
                                                                </li>
                                                            ))}
                                                        </ul>
                                                    </>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                </td>
                            </tr>
                            {/* Column totals — read-only summary row matching the reference */}
                            <tr className="bg-muted/40 text-xs font-semibold tabular-nums">
                                <td />
                                <td className="px-2 py-1.5 text-muted-foreground uppercase">Total</td>
                                {prefs.lineDescription && <td />}
                                {prefs.mrpHint && <td />}
                                <td className="px-1 py-1.5 text-right">{totalQty || ""}</td>
                                {prefs.freeQty && <td className="px-1 py-1.5 text-right">{totalFreeQty || ""}</td>}
                                <td />
                                <td />
                                {prefs.lineDiscount && (
                                    <>
                                        <td />
                                        <td className="px-1 py-1.5 text-right font-mono">{totalDisc > 0 ? fmt(totalDisc) : ""}</td>
                                    </>
                                )}
                                {prefs.lineTax && (
                                    <>
                                        <td />
                                        <td className="px-1 py-1.5 text-right font-mono">{totalTax > 0 ? fmt(totalTax) : ""}</td>
                                    </>
                                )}
                                <td className="px-2 py-1.5 text-right font-mono border-l border-border/40">{lineSubtotal > 0 ? fmt(lineSubtotal) : ""}</td>
                                <td />
                            </tr>
                        </tbody>
                    </table>
                </div>

                {/* ── Footer: actions + totals ─────────────────────────────── */}
                <div className="relative border-t border-border bg-card">
                    {/* `!isEditing` repeated here, not just on the toggle: the panel
                        must never render with stubbed (zero) costs even if the flag
                        were left set from a prior new-sale session. */}
                    {showProfit && !isEditing && (
                        <div className="absolute inset-0 z-20 bg-card/95 backdrop-blur-sm border-t border-border px-6 py-3 overflow-auto">
                            <div className="flex items-center justify-between mb-2">
                                <h3 className="text-sm font-semibold">Estimated Profit (live)</h3>
                                <button type="button" onClick={() => setShowProfit(false)} className="text-xs text-muted-foreground hover:text-foreground">
                                    Close &times;
                                </button>
                            </div>
                            <table className="w-full text-xs">
                                <thead className="text-muted-foreground border-b border-border">
                                    <tr>
                                        <th className="text-left py-1 font-medium">Item</th>
                                        <th className="text-right py-1 font-medium">Qty</th>
                                        <th className="text-right py-1 font-medium">Cost ₹</th>
                                        <th className="text-right py-1 font-medium">Sale (net) ₹</th>
                                        <th className="text-right py-1 font-medium">Profit ₹</th>
                                    </tr>
                                </thead>
                                <tbody className="font-mono tabular-nums">
                                    {lineProfits.map((lp) => (
                                        <tr key={lp.id} className="border-b border-border/50">
                                            <td className="py-1 font-sans">{lp.name}</td>
                                            <td className="text-right py-1">{lp.qty}</td>
                                            <td className="text-right py-1">{fmt(lp.cost * lp.qty)}</td>
                                            <td className="text-right py-1">{fmt(lp.revenue)}</td>
                                            <td className={`text-right py-1 font-semibold ${lp.profit < 0 ? "text-destructive" : ""}`}>
                                                {fmt(lp.profit)}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                                <tfoot>
                                    <tr className="border-t border-border">
                                        <td colSpan={4} className="py-1 text-right text-muted-foreground">Σ Line Profit</td>
                                        <td className="py-1 text-right font-mono font-semibold">{fmt(totalLineProfit)}</td>
                                    </tr>
                                    {overallDiscount > 0 && (
                                        <tr>
                                            <td colSpan={4} className="py-1 text-right text-muted-foreground">Less: Overall Discount</td>
                                            <td className="py-1 text-right font-mono">−{fmt(overallDiscount)}</td>
                                        </tr>
                                    )}
                                    <tr className="border-t border-border">
                                        <td colSpan={4} className="py-1.5 text-right text-sm font-semibold">Estimated Profit</td>
                                        <td className={`py-1.5 text-right font-mono font-bold text-sm ${estimatedProfit < 0 ? "text-destructive" : "text-green-600"}`}>
                                            ₹ {fmt(estimatedProfit)}
                                            <span className="ml-2 text-[10px] text-muted-foreground">({margin.toFixed(1)}%)</span>
                                        </td>
                                    </tr>
                                </tfoot>
                            </table>
                        </div>
                    )}

                    {/* ── Additional ledger rows ("+ Add Account") ─────────────
                        SALE / PURCHASE only. Each row is one extra JE leg —
                        positive amount = body direction (Cr on sale / Dr on
                        purchase, e.g. Packing Income); negative amount =
                        opposite direction (e.g. -50 on Discount Allowed =
                        Dr Discount Allowed 50, reducing the bill). The
                        signed sum flows into Total via chargesNet. */}
                    {copy.showPaymentBlock && (
                        <div className="px-6 py-3 border-t border-border space-y-1.5">
                            <p className="text-[11px] uppercase tracking-wide text-muted-foreground font-medium">Additional charges / income</p>
                            {charges.length > 0 && (
                                <div className={`${CHARGE_ROW_GRID} text-[11px] text-muted-foreground`}>
                                    <span>Ledger</span>
                                    <span>Description</span>
                                    <span className="text-right">{prefs.rateInclTax ? "Amount (incl. GST)" : "Amount"}</span>
                                    <span>GST rate</span>
                                    <span className="text-right">GST amount</span>
                                    <span className="text-right">Total</span>
                                    <span />
                                </div>
                            )}
                            {charges.map((c, idx) => (
                                <div key={c.id} className={CHARGE_ROW_GRID}>
                                    <GlAccountCombobox
                                        value={c.accountId}
                                        onChange={(acc) => setCharges((rows) => rows.map((r, i) => i === idx ? { ...r, account: acc, accountId: acc?.id ?? null } : r))}
                                        accounts={chargeAccounts}
                                        onMastersChanged={refreshRefData}
                                        placeholder="Ledger (e.g. Packing Income)"
                                        className="h-8 text-xs"
                                    />
                                    <Input
                                        type="text"
                                        value={c.description}
                                        onChange={(e) => setCharges((rows) => rows.map((r, i) => i === idx ? { ...r, description: e.target.value } : r))}
                                        placeholder="Description (optional)"
                                        className="h-8 text-xs"
                                    />
                                    <Input
                                        type="text"
                                        inputMode="decimal"
                                        value={c.amount}
                                        onChange={(e) => setCharges((rows) => rows.map((r, i) => i === idx ? { ...r, amount: numSigned(e.target.value) } : r))}
                                        className="h-8 text-xs text-right"
                                        placeholder="0 (− for opposite)"
                                        title={`${prefs.rateInclTax ? "Amount including GST" : "Amount before GST"}. Positive = body direction (Cr on sale / Dr on purchase). Negative = opposite side.`}
                                    />
                                    {/* GST on this row — the Shipping row's rates. The GST
                                        posts to the tax ledgers (input credit on a purchase). */}
                                    <select
                                        value={c.taxRate === "" ? "0" : c.taxRate}
                                        onChange={(e) => setCharges((rows) => rows.map((r, i) => i === idx ? { ...r, taxRate: e.target.value === "0" ? "" : e.target.value } : r))}
                                        className="h-8 rounded-md border bg-background px-2 text-xs"
                                        aria-label="GST rate on this charge"
                                    >
                                        {(SHIPPING_GST_RATES.some((r) => String(r) === (c.taxRate || "0"))
                                            ? [...SHIPPING_GST_RATES]
                                            : [...SHIPPING_GST_RATES, parseFloat(c.taxRate) || 0].sort((a, b) => a - b)
                                        ).map((r) => (
                                            <option key={r} value={String(r)}>{r === 0 ? "No GST" : `${r}%`}</option>
                                        ))}
                                    </select>
                                    <span className="text-right font-mono tabular-nums text-xs text-muted-foreground">
                                        {chargeRows[idx].tax !== 0 ? fmt(chargeRows[idx].tax) : "—"}
                                    </span>
                                    <span className="text-right font-mono tabular-nums text-xs">
                                        {fmt(chargeRows[idx].total)}
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => setCharges((rows) => rows.filter((_, i) => i !== idx))}
                                        aria-label="Remove charge row"
                                        className="h-8 w-8 inline-flex items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
                                    >
                                        ×
                                    </button>
                                </div>
                            ))}
                            <button
                                type="button"
                                onClick={() => setCharges((rows) => [...rows, newCharge()])}
                                className="text-xs text-primary hover:underline inline-flex items-center gap-1"
                            >
                                + Add Account
                            </button>
                        </div>
                    )}

                    <div className="grid grid-cols-[1fr_1fr] gap-8 px-6 py-4">
                        {/* Left: voucher-level actions */}
                        <div className="space-y-3 max-w-md">
                            {/* Parent voucher link — GRN→PO, Challan→SO, etc.
                                On pick, the lines auto-copy into the form (user
                                can edit qty for partial fulfilment). */}
                            {copy.linkParentType && (
                                <ParentVoucherPicker
                                    parentType={copy.linkParentType}
                                    pickedRef={parentLink?.reference ?? null}
                                    onClear={() => {
                                        setParentLink(null);
                                        setParentReturnCtx(null);
                                    }}
                                    label={copy.linkParentLabel ?? "Link to parent"}
                                    autoPickId={!voucherIdParam && parentIdParam ? Number(parentIdParam) : undefined}
                                    onPick={(parent) => {
                                        setParentLink({ id: parent.id, reference: parent.reference });
                                        // Carry over the parent's party so the user doesn't re-pick.
                                        if (parent.partyId != null && parent.partyType) {
                                            setParty({
                                                id: parent.partyId,
                                                kind: (parent.partyType === "customer" || parent.partyType === "company")
                                                    ? parent.partyType
                                                    : (copy.party === "Sundry Debtors" ? "customer" : "supplier"),
                                                name: parent.partyName ?? "",
                                                phone: parent.partyPhone ?? null,
                                                accountId: parent.accountId ?? null,
                                            } as PickedParty);
                                        }
                                        // Save the parent's reference + date for downstream printing /
                                        // tracking — the form already reuses these for supplier-bill.
                                        setHeader((h) => ({
                                            ...h,
                                            refNumber: parent.reference,
                                            refDate: parent.date ? parent.date.slice(0, 10) : h.refDate,
                                        }));
                                        if (kind === "SALE_RETURN") {
                                            setParentReturnCtx({
                                                bundleSnapshot: parent.bundleSnapshotJson ?? null,
                                                priorClawBackByKit: parent.priorClawBackByKit ?? {},
                                                origLines: parent.lines.map((l) => ({
                                                    productId: l.product.id,
                                                    kitGroupId: l.kitGroupId ?? null,
                                                    soldQty: Number(l.quantity) || 0,
                                                    alreadyReturnedQty: Number(l.returnedQty ?? 0) || 0,
                                                    origDiscountAmt: Number(l.discountAmt) || 0,
                                                    origBundleDiscountExcl: Number(l.bundleDiscountAmt ?? 0) || 0,
                                                })),
                                            });
                                        } else {
                                            setParentReturnCtx(null);
                                            if (parent.bundleSnapshotJson?.kits?.length) {
                                                const snapMap: Record<string, VoucherBundleSnapshotKit> = {};
                                                for (const k of parent.bundleSnapshotJson.kits) snapMap[k.kitGroupId] = k;
                                                setBundleSnapshots(snapMap);
                                            } else {
                                                setBundleSnapshots({});
                                            }
                                        }

                                        // Verbatim line copy — for SALE_RETURN default to remaining returnable qty.
                                        const copiedLines = parent.lines
                                            .map((l) => {
                                                const origQty = Number(l.quantity) || 0;
                                                const alreadyRet = Number(l.returnedQty ?? 0) || 0;
                                                const targetQty = kind === "SALE_RETURN"
                                                    ? Math.max(0, round2Bundle(origQty - alreadyRet))
                                                    : origQty;
                                                if (kind === "SALE_RETURN" && targetQty <= 0) return null;
                                                const ratio = origQty > 0 ? targetQty / origQty : 1;
                                                const discAmt = round2Bundle((Number(l.discountAmt) || 0) * ratio);
                                                const bundleDisc = round2Bundle((Number(l.bundleDiscountAmt ?? 0) || 0) * ratio);
                                                const noteText = l.note ?? l.description ?? "";
                                                return {
                                                    id: nextLineId(),
                                                    service: null,
                                                    product: {
                                                        id: l.product.id,
                                                        sku: l.product.sku,
                                                        name: l.product.name,
                                                        unitCode: l.product.unit.code,
                                                        stock: null,
                                                        salePrice: null,
                                                        costPrice: null,
                                                        mrp: null,
                                                    },
                                                    quantity: String(targetQty),
                                                    freeQty: l.freeQty != null && Number(l.freeQty) > 0 ? String(Number(l.freeQty)) : "",
                                                    // Stored rate is EXCLUSIVE → show inclusive when the form is in
                                                    // tax-inclusive mode, so the derived voucher's total matches the source.
                                                    rate: String((() => {
                                                        const excl = Number(l.rate) || 0;
                                                        const tr = Number(l.taxRate) || 0;
                                                        return prefs.rateInclTax && tr > 0 ? Math.round(excl * (1 + tr / 100) * 100) / 100 : excl;
                                                    })()),
                                                    mrpRupees: "",
                                                    discountPct: kind === "SALE_RETURN" ? "" : (Number(l.discountPct) > 0 ? String(Number(l.discountPct)) : ""),
                                                    discountAmt: discAmt > 0 ? String(discAmt) : "",
                                                    taxRate: Number(l.taxRate) > 0 ? String(Number(l.taxRate)) : "",
                                                    taxAmount: Number(l.taxAmount) > 0 ? String(round2Bundle(Number(l.taxAmount) * ratio)) : "",
                                                    amountInput: "",
                                                    description: noteText,
                                                    showDescription: !!noteText,
                                                    kitGroupId: l.kitGroupId ?? null,
                                                    bundleId: l.bundleId ?? null,
                                                    bundleName: l.bundleName ?? null,
                                                    bundleDiscountAmt: bundleDisc,
                                                } satisfies LineState;
                                            })
                                            .filter((x): x is NonNullable<typeof x> => x !== null);
                                        setLines(copiedLines.length === 0 ? [newLine()] : copiedLines);
                                    }}
                                />
                            )}

                            {/* Challan-only: persist printable price visibility on the voucher. */}
                            {copy.showShowPricesToggle && (
                                <div className="flex items-center justify-between rounded-md border border-border bg-muted/30 px-3 py-2 text-xs">
                                    <div>
                                        <p className="font-medium text-foreground">Show prices on printed challan</p>
                                        <p className="text-muted-foreground">Off → print shows quantities only. Useful for confidential B2B delivery.</p>
                                    </div>
                                    <Switch
                                        checked={showPricesOnPrint}
                                        onCheckedChange={(v) => setShowPricesOnPrint(v)}
                                    />
                                </div>
                            )}

                            <div>
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setShowDescription((s) => !s)}
                                    className="gap-1.5"
                                >
                                    <StickyNote size={13} />
                                    {showDescription ? "Hide" : "Add"} Description
                                </Button>
                                {showDescription && (
                                    <Input
                                        value={header.description}
                                        onChange={(e) => setHeader((h) => ({ ...h, description: e.target.value }))}
                                        placeholder={party ? `Narration (default: ${copy.narrationFallback(party.name)})` : "Narration (optional — invoice no auto-generated)"}
                                        className="mt-2 h-9"
                                    />
                                )}
                            </div>
                            <div className="flex gap-2">
                                <Button
                                    variant="outline"
                                    size="sm"
                                    disabled
                                    title="Attachments coming soon"
                                    className="gap-1.5 text-muted-foreground"
                                >
                                    <ImageIcon size={13} /> Add Image
                                </Button>
                                <Button
                                    variant="outline"
                                    size="sm"
                                    disabled
                                    title="Attachments coming soon"
                                    className="gap-1.5 text-muted-foreground"
                                >
                                    <FileText size={13} /> Add Document
                                </Button>
                            </div>
                        </div>

                        {/* Right: totals + payment */}
                        <div className="space-y-2 max-w-md ml-auto w-full">
                            {/* Subtotal — sum of line amounts before voucher-level adjustments. */}
                            <div className="grid grid-cols-[1fr_auto_auto] gap-3 items-center text-sm">
                                <span className="text-muted-foreground text-right">Subtotal</span>
                                <span className="w-20" />
                                <span className="w-28 text-right font-mono tabular-nums text-sm">{fmt(lineSubtotal)}</span>
                            </div>
                            {prefs.overallDiscount && (
                                <div className="grid grid-cols-[1fr_auto_auto] gap-3 items-center text-sm">
                                    <span className="text-muted-foreground text-right">Discount</span>
                                    <Input
                                        type="text"
                                        inputMode="decimal"
                                        value={header.discountPct}
                                        onChange={(e) => handleDiscountPctChange(parseDecimalInput(e.target.value))}
                                        className="h-8 w-20 text-xs text-right"
                                        placeholder="%"
                                    />
                                    <Input
                                        type="text"
                                        inputMode="decimal"
                                        value={header.discountAmt}
                                        onChange={(e) => handleDiscountAmtChange(parseDecimalInput(e.target.value))}
                                        className="h-8 w-28 text-xs text-right"
                                        placeholder="₹"
                                    />
                                </div>
                            )}
                            <div className="grid grid-cols-[1fr_auto_auto] gap-3 items-center text-sm">
                                <span className="text-muted-foreground text-right">Shipping</span>
                                <div className="flex items-center gap-2">
                                    <Input
                                        type="text"
                                        inputMode="decimal"
                                        value={header.shippingAmt}
                                        onChange={(e) => setHeader((h) => ({ ...h, shippingAmt: parseDecimalInput(e.target.value) }))}
                                        className="h-8 w-20 text-xs text-right"
                                        placeholder="0"
                                        title="Shipping before GST"
                                    />
                                    {/* GST on the freight. Follows the items until picked; the
                                        bill carries amount + GST, and the GST posts to the tax
                                        ledgers (input credit on a purchase). */}
                                    <select
                                        value={String(shippingGstRate)}
                                        onChange={(e) => setHeader((h) => ({ ...h, shippingGstRate: e.target.value }))}
                                        className="h-8 w-24 rounded-md border bg-background px-2 text-xs"
                                        aria-label="GST on shipping"
                                    >
                                        {shippingRateOptions.map((r) => (
                                            <option key={r} value={String(r)}>{r === 0 ? "No GST" : `GST ${r}%`}</option>
                                        ))}
                                    </select>
                                </div>
                                <span className="w-28 text-right font-mono tabular-nums text-sm">{fmt(shipping)}</span>
                            </div>
                            {shippingNet > 0 && shippingTax > 0.005 && (
                                <p className="text-right text-xs text-muted-foreground -mt-1">
                                    ₹{fmt(shippingNet)} + GST {shippingGstRate}% ₹{fmt(shippingTax)}
                                </p>
                            )}
                            {kind === "SALE_RETURN" && Math.abs(saleReturnClawBacks.netClawBackIncl) >= 0.005 && (
                                <div className="space-y-1 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                                    {saleReturnClawBacks.results
                                        .filter((r) => Math.abs(r.netAdjustmentIncl) >= 0.005)
                                        .map((r) => (
                                            <div key={r.kitGroupId} className="flex justify-between gap-2 font-medium">
                                                <span>
                                                    {r.netAdjustmentIncl > 0
                                                        ? `Bundle claw-back (${r.bundleName})`
                                                        : `Bundle claw-back restored (${r.bundleName})`}
                                                </span>
                                                <span className="tabular-nums">
                                                    {r.netAdjustmentIncl > 0 ? `−₹${fmt(r.netAdjustmentIncl)}` : `+₹${fmt(Math.abs(r.netAdjustmentIncl))}`}
                                                </span>
                                            </div>
                                        ))}
                                    {grandTotal <= 0 && saleReturnClawBacks.netClawBackIncl > 0.005 && (
                                        <p className="font-medium text-destructive">
                                            Partial return refused: net refund ≤ ₹0 after losing bundle discount.
                                        </p>
                                    )}
                                </div>
                            )}
                            {/* Total + inline Round Off — Vyapar-style merged row.
                                Checkbox + ₹ input sit to the LEFT of the bold Total
                                label, saving one row of vertical space vs a separate
                                Round Off line. The auto-compute / manual-override
                                logic is unchanged — only the layout was flattened. */}
                            <div className="grid grid-cols-[auto_auto_1fr_auto] gap-3 items-center text-base font-bold border-t border-border pt-2">
                                <label className="flex items-center gap-1.5 text-xs font-normal text-muted-foreground cursor-pointer">
                                    <Checkbox
                                        checked={enableRoundOff}
                                        onCheckedChange={(v) => {
                                            const next = v === true;
                                            setEnableRoundOff(next);
                                            // Re-arm auto-compute on toggle: untick clears the value,
                                            // re-tick re-derives from the current pre-round total.
                                            setRoundOffManuallyEdited(false);
                                            if (!next) setHeader((h) => ({ ...h, roundOff: "" }));
                                        }}
                                    />
                                    Round Off
                                </label>
                                {enableRoundOff ? (
                                    <Input
                                        type="text"
                                        inputMode="decimal"
                                        value={header.roundOff}
                                        onChange={(e) => {
                                            // Once the user types here, stop auto-recomputing.
                                            setRoundOffManuallyEdited(true);
                                            setHeader((h) => ({ ...h, roundOff: numSigned(e.target.value) }));
                                        }}
                                        className="h-7 w-20 text-xs text-right font-normal"
                                        placeholder="0"
                                        title="Auto-computed; edit to override"
                                    />
                                ) : (
                                    <span />
                                )}
                                <span className="text-right">Total</span>
                                <span className="w-28 text-right font-mono tabular-nums">₹ {fmt(grandTotal)}</span>
                            </div>
                            {copy.showPaymentBlock && (
                                <div className="pt-2 border-t border-border space-y-1.5">
                                    <p className="text-[11px] uppercase tracking-wide text-muted-foreground font-medium">Received In</p>

                                    {/* Multi-tender rows. Each row = one Dr leg on the sale's JE.
                                        Operator picks any cash / bank / wallet ledger; the system
                                        auto-fills the AR Balance row below for the remainder. */}
                                    {tenders.map((t, idx) => (
                                        <div key={t.id} className="grid grid-cols-[auto_1fr_auto_auto] gap-2 items-center">
                                            {/* Full-payment tick — fills this tender to cover the whole balance. */}
                                            <Checkbox
                                                checked={Math.abs(balance) < 0.005}
                                                title="Received in full via this method"
                                                onCheckedChange={(v) => {
                                                    if (v === true) {
                                                        setTenders((rows) => {
                                                            const others = rows.reduce((s, r, i) => i === idx ? s : s + (parseFloat(r.amount) || 0), 0);
                                                            return rows.map((r, i) => i === idx ? { ...r, amount: Math.max(0, grandTotal - others).toFixed(2) } : r);
                                                        });
                                                    } else {
                                                        setTenders((rows) => rows.map((r, i) => i === idx ? { ...r, amount: "" } : r));
                                                    }
                                                }}
                                            />
                                            <GlAccountCombobox
                                                value={t.accountId}
                                                onChange={(acc) => {
                                                    setTenders((rows) => rows.map((r, i) => i === idx ? { ...r, account: acc, accountId: acc?.id ?? null } : r));
                                                    // Remember the primary "Received In" pick for next time.
                                                    if (idx === 0 && acc?.id != null) {
                                                        try { window.localStorage.setItem(LAST_PAYMENT_KEY, String(acc.id)); }
                                                        catch { /* ignore */ }
                                                    }
                                                }}
                                                accounts={cashBankAccounts}
                                                onMastersChanged={refreshRefData}
                                                placeholder="Cash / Bank"
                                                className="h-8 text-xs"
                                            />
                                            <Input
                                                type="text"
                                                inputMode="decimal"
                                                value={t.amount}
                                                onChange={(e) => setTenders((rows) => rows.map((r, i) => i === idx ? { ...r, amount: parseDecimalInput(e.target.value) } : r))}
                                                className="h-8 w-24 text-xs text-right"
                                                placeholder="0"
                                            />
                                            <button
                                                type="button"
                                                onClick={() => setTenders((rows) => rows.filter((_, i) => i !== idx))}
                                                aria-label="Remove tender row"
                                                className="h-8 w-8 inline-flex items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
                                            >
                                                ×
                                            </button>
                                        </div>
                                    ))}

                                    {/* + More payment option — appends a blank tender row defaulted
                                        to the cash/bank account already picked on the left (paymentAccount)
                                        or the first cashBankAccount as a fallback. */}
                                    <button
                                        type="button"
                                        onClick={() => {
                                            const seed = paymentAccount ?? cashBankAccounts[0] ?? null;
                                            // Suggest the remaining balance as the new row's amount.
                                            const suggest = balance > 0 ? balance.toFixed(2) : "";
                                            setTenders((rows) => [...rows, newTender(seed, suggest)]);
                                        }}
                                        className="text-xs text-primary hover:underline inline-flex items-center gap-1"
                                    >
                                        + More payment option
                                    </button>

                                    {/* Auto Balance row — what's still owed by the customer after
                                        the explicit tenders above. On save, this gets appended as
                                        a real tender row pointing at the party's AR account so
                                        every JE Dr is backed by an explicit row. */}
                                    {balance > 0.005 && (
                                        <div className="grid grid-cols-[1fr_auto_auto] gap-2 items-center text-sm font-semibold pt-1">
                                            <span className="text-right text-muted-foreground">
                                                {walkInMustPay
                                                    ? "Still to collect (walk-in pays in full)"
                                                    : <>Balance → {party?.name ?? "Customer AR"}</>}
                                            </span>
                                            <span className="w-24" />
                                            <span className="w-28 text-right font-mono tabular-nums text-destructive">
                                                ₹ {fmt(balance)}
                                            </span>
                                        </div>
                                    )}
                                    {balance < -0.005 && (
                                        <div className="grid grid-cols-[1fr_auto_auto] gap-2 items-center text-sm font-semibold pt-1">
                                            <span className="text-right text-muted-foreground">Overpaid</span>
                                            <span className="w-24" />
                                            <span className="w-28 text-right font-mono tabular-nums text-destructive">
                                                ₹ {fmt(Math.abs(balance))}
                                            </span>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>
                </div>

            </ScrollArea>

            {/* ── Sticky action bar ────────────────────────────────────── */}
            <VoucherActionBar
                onCancel={handleClose}
                onSave={() => submit(true, printAfterSave)}
                onSaveDraft={() => submit(false, printAfterSave)}
                showSaveDraft
                showSave={isEditing || canPost}
                showPrintToggle
                printAfterSave={printAfterSave}
                onPrintAfterSaveChange={setPrintAfterSave}
                showThermalToggle
                thermal={thermal}
                onThermalChange={setThermal}
                saving={saving}
                leftContent={
                    <div className="mr-auto flex items-center gap-2">
                        {/* Bill-wise link. Only once the voucher exists and has a party:
                            an unsaved bill has no spine row for a link to point at, and a
                            link is always measured on a party ledger. */}
                        {spineId != null && party?.accountId != null && (
                            <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setLinkOpen(true)}
                                className="gap-1.5 text-muted-foreground hover:text-foreground"
                                title="Link this bill to the party's receipts, credit notes, purchases or journals"
                            >
                                <Link2 size={14} /> Link Payment
                            </Button>
                        )}
                        {isEditing && editVoucherId != null && loadedLifecycle && (
                            <div className="ml-2 flex items-center gap-3">
                                <LifecycleActions
                                    voucher={loadedLifecycle}
                                    apiBasePath={`/api/inventory/vouchers/${editVoucherId}`}
                                    listPath={copy.listPath}
                                    label={copy.title}
                                    canCancel={canCancel}
                                    canDelete={canDelete}
                                    canHardDelete={canHardDelete}
                                    onChanged={closeForm}
                                />
                                {editingWasPosted && (
                                    <span className="text-[11px] text-amber-600 italic">
                                        Will reverse + re-post on save (reference preserved)
                                    </span>
                                )}
                            </div>
                        )}
                    </div>
                }
                extraButtons={
                    // Hidden while EDITING: an existing voucher's lines are rebuilt
                    // as product stubs with `costPrice: null` (see the edit-load
                    // mapping), so every line would price at cost 0 and report the
                    // whole sale as profit. Populating real costs would add a
                    // cost-map query to every voucher open; snapshotting cost at
                    // save time needs a `costAtSale` column and a second cost source
                    // that could drift from the derived cost BI and the P&L use.
                    // The panel is decision support for pricing a NEW sale, so it is
                    // simply not offered on edit — absent beats wrong.
                    copy.showProfit && !isEditing ? (
                        <Button variant="outline" onClick={() => setShowProfit((s) => !s)} title="Show estimated profit (live)">
                            {showProfit ? "Hide" : "Show"} Profit
                        </Button>
                    ) : undefined
                }
            />
            <UnsavedChangesDialog
                open={closeDialogOpen}
                onOpenChange={setCloseDialogOpen}
                onSaveDraft={() => submit(false)}
                onDiscard={closeForm}
                saveDraftDisabled={saving}
            />

            {/* Bill-wise link. The voucher is already posted here, so the popup
                writes the links itself; it asks the server how much of this bill is
                still open and offers only the party's opposite-side vouchers. */}
            {spineId != null && party?.accountId != null && (
                <BillLinkDialog
                    open={linkOpen}
                    onOpenChange={setLinkOpen}
                    accountId={party.accountId}
                    partyName={party.name}
                    voucherId={spineId}
                    onSaved={() => toast.success("Bill-wise link saved.")}
                />
            )}

            {/* Credit refused. Raise the customer's limit here and the save that
                was refused runs again by itself — the filled-in bill is not lost. */}
            {creditBlock && (
                <CreditLimitDialog
                    open
                    onOpenChange={(v) => { if (!v) setCreditBlock(null); }}
                    detail={creditBlock.detail}
                    partyName={party?.name ?? "this customer"}
                    canEdit={canEditCreditLimit}
                    onSaved={() => { const again = creditBlock.retry; setCreditBlock(null); again(); }}
                />
            )}
        </div>
    );
}

export function TradingVoucherPage(props: { kind?: TradingKind }) {
    return (
        <Suspense fallback={<div>Loading…</div>}>
            <TradingVoucherPageInner {...props} />
        </Suspense>
    );
}
