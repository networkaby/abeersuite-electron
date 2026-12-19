import "server-only";
import { loadCustomerCoupons } from "@/modules/coupons/lib/customerCoupons";

export type PortalCoupon = {
    id: number;
    /** Null when the offer has no code to type. */
    code: string | null;
    /** Applies by itself at checkout. */
    auto: boolean;
    title: string;
    /** What it gives, in words: "10% off up to ₹500", "₹200 off", "Free Mouse". */
    benefit: string;
    /** What it works on: "Only on Printers", "On all items". */
    items: string;
    description: string | null;
    minBill: number | null;
    endsAt: string | null;
    /** Issued to this customer (a milestone reward, a personal code). */
    mine: boolean;
    /** Uses left for this profile, when the coupon has a per-customer limit. */
    usesLeft: number | null;
    /** "New customers only" / "Returning customers only", or null. */
    forWhom: string | null;
};

/**
 * The coupons a profile can use online right now (customerCoupons.ts, the shop
 * ones). The portal's My Coupons and the customer app both read it. Checkout
 * still checks every rule again when a code is applied.
 */
export async function loadPortalCoupons(accountId: number): Promise<PortalCoupon[]> {
    return (await loadCustomerCoupons(accountId)).flatMap((c) => c.channels === "POS" ? [] : [{
        id: c.id, code: c.code, auto: c.auto, title: c.name, benefit: c.benefit, items: c.items, description: c.description,
        minBill: c.minBill, endsAt: c.endsAt, mine: c.mine, usesLeft: c.usesLeft,
        forWhom: c.eligibility === "NEW" ? "New customers only" : c.eligibility === "RETURNING" ? "Returning customers only" : null,
    }]);
}
