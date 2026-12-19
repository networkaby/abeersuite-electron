// Unit tests: POS screen bill maths (billMath.ts). Run with `pnpm test:unit`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { lineFloorExcl, lineHeadroom, loyaltyRedemption, shareBillDiscount, tierAfterCoupon } from "./billMath";
import type { CartLine, Snapshot } from "@/modules/pos/lib/posDraftTypes";

const line = (o: Partial<CartLine>): CartLine =>
    ({ productId: 1, sku: "S", name: "N", qty: 1, unitPrice: 100, description: "", taxRate: 0, ...o }) as CartLine;

const RATES: NonNullable<Snapshot["loyaltyRates"]> = {
    enabled: true, earnEnabled: true, redeemEnabled: true, globalEarnRatePer: 100, redeemValue: 1,
    expiryEnabled: false, expiryDays: 0, minEarnInvoiceValue: null, minRedeemInvoiceValue: null,
    minRedeemPoints: null, maxRedeemPctOfBill: null,
};

const loyalty = (o: Partial<Parameters<typeof loyaltyRedemption>[0]> = {}) => {
    const cart = o.cart ?? [line({ qty: 1, unitPrice: 1000 })];
    return loyaltyRedemption({
        eb: null,
        snapshot: { loyaltyRates: RATES, loyaltyPoints: 500 },
        cart,
        lineRows: cart.map((l) => ({ amount: l.qty * l.unitPrice, taxAmount: 0, gross: l.qty * l.unitPrice })),
        shippingAmt: 0, discountAmount: 0, manualChargesNet: 0, floorRoom: Infinity,
        editLinesUnchanged: false, redeemOn: true, redeemPointsStr: "200",
        lineProtected: (l) => !!l.protected,
        ...o,
    });
};

test("lineFloorExcl: sale price backed out of GST; service and no price -> null", () => {
    assert.equal(lineFloorExcl(line({ salePaise: 11800, taxRate: 18 })), 100);
    assert.equal(lineFloorExcl(line({ salePaise: 5000 })), 50);
    assert.equal(lineFloorExcl(line({ salePaise: null })), null);
    assert.equal(lineFloorExcl(line({ kind: "service", salePaise: 5000 })), null);
});

test("loyalty: asks 200 of 500 points on a ₹1000 bill -> 200 pts, ₹200", () => {
    const r = loyalty();
    assert.equal(r.redeemPts, 200);
    assert.equal(r.redemptionRupees, 200);
});

test("loyalty: never more than the balance", () => {
    assert.equal(loyalty({ redeemPointsStr: "900" }).redeemPts, 500);
});

test("loyalty: bill cap % limits the points", () => {
    const r = loyalty({ snapshot: { loyaltyRates: { ...RATES, maxRedeemPctOfBill: 10 }, loyaltyPoints: 500 } });
    assert.equal(r.maxRedeemablePts, 100);
    assert.equal(r.redeemPts, 100);
});

test("loyalty: protected and service lines are outside the base", () => {
    const r = loyalty({ cart: [line({ unitPrice: 1000, protected: true }), line({ productId: -1, kind: "service", unitPrice: 500 })] });
    assert.equal(r.redeemPts, 0);
});

test("loyalty: below the min bill, or switched off -> 0", () => {
    assert.equal(loyalty({ snapshot: { loyaltyRates: { ...RATES, minRedeemInvoiceValue: 5000 }, loyaltyPoints: 500 } }).redeemPts, 0);
    assert.equal(loyalty({ redeemOn: false }).redeemPts, 0);
    assert.equal(loyalty({ snapshot: { loyaltyRates: { ...RATES, redeemEnabled: false }, loyaltyPoints: 500 } }).redeemPts, 0);
});

test("loyalty: under min points -> 0", () => {
    assert.equal(loyalty({ snapshot: { loyaltyRates: { ...RATES, minRedeemPoints: 300 }, loyaltyPoints: 500 } }).redeemPts, 0);
});

test("loyalty: the lowest-price wall limits the points", () => {
    assert.equal(loyalty({ floorRoom: 50 }).redeemPts, 50);
});

test("headroom: room above the sale price, per piece and in total", () => {
    // 2 pcs at ₹120 with a ₹100 floor (no GST) -> ₹40 room; ₹10 bill-wide cut
    const l = line({ qty: 2, unitPrice: 120, salePaise: 10000 });
    const r = lineHeadroom([l], [0], 10);
    assert.equal(r.lineGapRupees.get(l), 15);
    assert.equal(r.totalGapRupees, 30);
});

test("headroom: no floor anywhere -> no hint", () => {
    const r = lineHeadroom([line({})], [0], 0);
    assert.equal(r.totalGapRupees, null);
    assert.equal(r.lineGapRupees.size, 0);
});

const inclTotal = (cart: CartLine[], rates: number[]) =>
    cart.reduce((s, l, i) => s + l.qty * rates[i] * (1 + l.taxRate / 100), 0);

test("bill discount: comes off the bill exactly, shared by room, GST mixed", () => {
    const cart = [
        line({ qty: 2, unitPrice: 100, taxRate: 18, salePaise: 10000 }), // room 36
        line({ productId: 2, qty: 1, unitPrice: 100, taxRate: 5, salePaise: 9300 }), // room 12
        line({ productId: 3, unitPrice: 500 }), // no lowest price
        line({ productId: -1, kind: "service", unitPrice: 200, taxRate: 18 }),
    ];
    const r = shareBillDiscount(cart, [0, 0, 0, 0], 0, 24);
    assert.equal(r.max, 48);
    assert.equal(r.applied, 24);
    const before = inclTotal(cart, cart.map((l) => l.unitPrice));
    assert.ok(Math.abs(before - inclTotal(cart, r.unitPrices!) - 24) < 1e-6);
    assert.equal(r.unitPrices![2], 500);
    assert.equal(r.unitPrices![3], 200);
});

test("bill discount: stops at the gap, no line below its lowest price", () => {
    const cart = [line({ qty: 3, unitPrice: 120, salePaise: 10000 }), line({ productId: 2, unitPrice: 50, salePaise: 5000 })];
    const r = shareBillDiscount(cart, [6, 0], 0, 1000);
    assert.equal(r.applied, 54); // 60 room − 6 level discount
    assert.ok(r.unitPrices![0] * 3 - 6 >= 300 - 1e-6);
    assert.equal(r.unitPrices![1], 50);
});

test("bill discount: points and coupon are kept, the discount shrinks", () => {
    const r = shareBillDiscount([line({ unitPrice: 120, salePaise: 10000 })], [0], 15, 20);
    assert.equal(r.applied, 4.99);
});

test("bill discount: nothing typed, no room, or no lowest price -> prices untouched", () => {
    assert.equal(shareBillDiscount([line({ unitPrice: 120, salePaise: 10000 })], [0], 0, 0).unitPrices, null);
    assert.deepEqual(shareBillDiscount([line({ salePaise: 10000 })], [0], 0, 5), { max: 0, applied: 0, unitPrices: null });
    assert.deepEqual(shareBillDiscount([line({})], [0], 0, 5), { max: null, applied: 0, unitPrices: null });
});

test("tier after coupon: whole bill, only the covered products, or untouched", () => {
    const cart = [line({ productId: 1 }), line({ productId: 2 }), line({ productId: 1 })];
    assert.deepEqual(tierAfterCoupon(cart, [10, 20, 30], { droppedTier: true }), [0, 0, 0]);
    assert.deepEqual(tierAfterCoupon(cart, [10, 20, 30], { droppedTier: true, coversProductIds: [1] }), [0, 20, 0]);
    assert.deepEqual(tierAfterCoupon(cart, [10, 20, 30], { droppedTier: false }), [10, 20, 30]);
    assert.deepEqual(tierAfterCoupon(cart, [10, 20, 30], null), [10, 20, 30]);
});
