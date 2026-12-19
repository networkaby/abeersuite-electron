import { create } from "zustand";
import type { SetStateAction } from "react";
import type { Snapshot, CartLine, ChargeRow } from "@/modules/pos/lib/posDraftTypes";
import type { VoucherBundleSnapshotKit } from "@/modules/inventory/lib/bundles";

// ── POS draft (in-memory, no persist) ────────────────────────────────────────
//
// The slice of a POS voucher that is safe to carry across a mode switch: the
// chosen customer, the goods cart, and the generic bill adjustments (shipping /
// round-off / charges). Because a Zustand store is a module-level singleton, it
// survives the <Link> navigation between /vouchers/pos/new ↔ /order ↔ /estimate
// — so a cashier who has half-built a Sale can flip to Order or Estimate without
// losing the cart. NO persist middleware: a half-built money cart must not
// resurrect across a reload / next day (stale prices, a different shift).
//
// Deliberately NOT in the store (kept local to each screen):
//   • Sale-only money state — tender splits, the open shift, surplus.
//   • Server-validated money fields — coupon, loyalty redemption, gift card.
//     Their ₹ value is tied to the exact cart+customer; carrying them across a
//     mode switch (where the cart can change) would risk a stale amount. Phase 2
//     can revisit once each screen re-validates on cart change.
//   • Transient UI — product search box, dialogs, the loaded product list.
//
// Setters mirror React's `Dispatch<SetStateAction<T>>` so the existing call
// sites in both screens (`setCart((p) => …)`, `setCart([])`) work unchanged.

function applyAction<T>(prev: T, action: SetStateAction<T>): T {
    return typeof action === "function" ? (action as (p: T) => T)(prev) : action;
}

export type ConvertFrom = { id: number; ref: string; kind: "order" | "estimate" };

type PosDraftState = {
    snapshot: Snapshot | null;
    cart: CartLine[];
    bundleSnapshots: Record<string, VoucherBundleSnapshotKit>;
    shippingAmtStr: string;
    /// The Discount ₹ box — one tax-inclusive amount off the whole bill.
    billDiscountStr: string;
    roundOffStr: string;
    roundOffManuallyEdited: boolean;
    charges: ChargeRow[];
    // Repair ticket this draft was preloaded from (Generate Bill). Rides through
    // to /api/pos/sale so the resulting voucher links back to the ticket. Cleared
    // by reset() and on a manual customer change (see usePosBilling).
    ticketId: number | null;
    // ⇄ convert: the existing estimate / order this draft was opened from. The
    // next Sale (or Order, from an estimate) saves with a link back to it, so
    // the source shows "Converted". Cleared by reset() and after every save.
    convertFrom: ConvertFrom | null;
    // Bill key — one random id per bill, sent on every Save of it, so a Save
    // retried after a lost reply is answered "already saved" by the server
    // instead of billing twice (UniversalVoucher.requestKey). Made on the first
    // Save, kept through failed Saves and cart edits, and dropped when the cart
    // empties (saved, cleared) or the draft resets — that is a new bill.
    billKey: string | null;
    /// This bill's key, made now if it has none yet.
    takeBillKey: () => string;
    setConvertFrom: (v: SetStateAction<ConvertFrom | null>) => void;
    setSnapshot: (v: SetStateAction<Snapshot | null>) => void;
    setTicketId: (v: SetStateAction<number | null>) => void;
    setCart: (v: SetStateAction<CartLine[]>) => void;
    setBundleSnapshots: (v: SetStateAction<Record<string, VoucherBundleSnapshotKit>>) => void;
    setShippingAmtStr: (v: SetStateAction<string>) => void;
    setBillDiscountStr: (v: SetStateAction<string>) => void;
    setRoundOffStr: (v: SetStateAction<string>) => void;
    setRoundOffManuallyEdited: (v: SetStateAction<boolean>) => void;
    setCharges: (v: SetStateAction<ChargeRow[]>) => void;
    /// Clear the whole draft. Used by edit mode (mount + unmount) to isolate an
    /// existing-voucher edit from the carried draft. The new-voucher success path
    /// clears fields individually (it keeps the customer for a quick re-bill).
    reset: () => void;
};

const initialDraft: Pick<
    PosDraftState,
    "snapshot" | "cart" | "bundleSnapshots" | "shippingAmtStr" | "billDiscountStr" | "roundOffStr" | "roundOffManuallyEdited" | "charges" | "ticketId" | "convertFrom" | "billKey"
> = {
    snapshot: null,
    cart: [],
    bundleSnapshots: {},
    shippingAmtStr: "",
    billDiscountStr: "",
    roundOffStr: "",
    roundOffManuallyEdited: false,
    charges: [],
    ticketId: null,
    convertFrom: null,
    billKey: null,
};

export const usePosDraftStore = create<PosDraftState>((set, get) => ({
    ...initialDraft,
    takeBillKey: () => {
        const key = get().billKey ?? crypto.randomUUID();
        set({ billKey: key });
        return key;
    },
    setSnapshot: (v) => set((s) => ({ snapshot: applyAction(s.snapshot, v) })),
    setTicketId: (v) => set((s) => ({ ticketId: applyAction(s.ticketId, v) })),
    setConvertFrom: (v) => set((s) => ({ convertFrom: applyAction(s.convertFrom, v) })),
    setCart: (v) => set((s) => {
        const cart = applyAction(s.cart, v);
        return cart.length ? { cart } : { cart, bundleSnapshots: {}, billKey: null, billDiscountStr: "" };
    }),
    setBundleSnapshots: (v) => set((s) => ({ bundleSnapshots: applyAction(s.bundleSnapshots, v) })),
    setShippingAmtStr: (v) => set((s) => ({ shippingAmtStr: applyAction(s.shippingAmtStr, v) })),
    setBillDiscountStr: (v) => set((s) => ({ billDiscountStr: applyAction(s.billDiscountStr, v) })),
    setRoundOffStr: (v) => set((s) => ({ roundOffStr: applyAction(s.roundOffStr, v) })),
    setRoundOffManuallyEdited: (v) => set((s) => ({ roundOffManuallyEdited: applyAction(s.roundOffManuallyEdited, v) })),
    setCharges: (v) => set((s) => ({ charges: applyAction(s.charges, v) })),
    reset: () => set(initialDraft),
}));
