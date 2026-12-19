// Unit tests: which coupons an online order gets (no DB — a stub answers the reads).
// Run with `pnpm test:unit`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { selectCouponSlots } from "./applyCoupon";
import type { BillBenefits, EvalInput } from "./couponMath";

const row = (o: Record<string, unknown>) => ({
    id: 1, code: null, name: "C", type: "PERCENT", channels: "BOTH", applyMode: "CODE", percentOff: 10,
    maxDiscountAmt: null, flatAmt: null, freeProductId: null, freeQty: null, freeDiscountPct: null, buyProductId: null,
    buyQty: null, getQty: null, setPriceAmt: null, startsAt: null, endsAt: null, minBillValue: null, eligibility: "ANY",
    stackable: true, stackScope: "BILL", independent: false, ownerAccountId: null, isActive: true, totalUsageLimit: null,
    perCustomerLimit: null, isPrivate: false, rules: [], ...o,
});
const tenOff = row({ id: 1, applyMode: "AUTO" });
const typedTen = row({ id: 2, code: "TEN" });
const freeMouse = row({ id: 3, code: "MOUSE", type: "FREE_ITEM", freeProductId: 50, freeDiscountPct: 100, independent: true });
const halfMouse = row({ id: 4, code: "HALF", type: "FREE_ITEM", freeProductId: 7, freeDiscountPct: 50, independent: true });
const giftMouse = row({ id: 5, code: "GIFT", type: "FREE_ITEM", freeProductId: 50, freeDiscountPct: 100 });

const input: EvalInput = {
    accountId: 9, lines: [{ productId: 7, groupId: null, categoryId: null, brandId: null, qty: 1, unitPrice: 1000 }],
    goodsValue: 1000, billBeforeCoupon: 1000, isNewCustomer: false, now: new Date("2026-12-19T06:00:00Z"),
};
const bill: BillBenefits = { lineTierRupees: [0], loyaltyRupees: 0, maxTotalDiscountPct: null, maxCouponDiscountPct: null };

const pick = (code: string | null, rows: ReturnType<typeof row>[], o: { autoApply?: boolean; protectedProductIds?: Set<number> } = {}) => {
    const tx = {
        coupon: {
            findFirst: async () => rows.find((r) => r.code === code) ?? null,
            findMany: async () => rows.filter((r) => r.applyMode === "AUTO"),
        },
    } as unknown as Parameters<typeof selectCouponSlots>[0];
    return selectCouponSlots(tx, { code, autoApply: true, channel: "SHOP", input, bill, ...o });
};
const ids = (r: Awaited<ReturnType<typeof pick>>) => ({
    money: "coupon" in r.money ? r.money.coupon.id : r.money.kind, onTop: r.onTop?.coupon.id ?? null, moneyTyped: r.moneyTyped,
});

test("a typed on-top code keeps the auto money offer", async () => {
    assert.deepEqual(ids(await pick("MOUSE", [tenOff, freeMouse])), { money: 1, onTop: 3, moneyTyped: false });
    assert.deepEqual(ids(await pick("HALF", [tenOff, halfMouse])), { money: 1, onTop: 4, moneyTyped: false });
    assert.deepEqual(ids(await pick("MOUSE", [tenOff, freeMouse], { autoApply: false })), { money: "none", onTop: 3, moneyTyped: false });
});

test("a typed money code replaces the auto money offer and keeps the auto on-top one", async () => {
    const autoMouse = { ...freeMouse, applyMode: "AUTO", code: null };
    assert.deepEqual(ids(await pick("TEN", [tenOff, typedTen, autoMouse])), { money: 2, onTop: 3, moneyTyped: true });
    assert.deepEqual(ids(await pick("NOPE", [tenOff])), { money: "error", onTop: null, moneyTyped: true });
});

test("a protected product is never given free", async () => {
    const protectedProductIds = new Set([50]);
    assert.equal((await pick("MOUSE", [freeMouse], { protectedProductIds })).money.kind, "error");
    assert.equal((await pick("GIFT", [giftMouse], { protectedProductIds })).money.kind, "error");
    assert.equal((await pick(null, [{ ...giftMouse, applyMode: "AUTO" }], { protectedProductIds })).money.kind, "none");
    assert.equal((await pick("GIFT", [giftMouse])).money.kind, "money-grant");
});
