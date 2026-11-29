// Unit tests: server bundle resolver ignores client-sent terms. Run with `pnpm test:unit`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { deriveKitSetCount, resolveAndValidateBundleLines } from "./bundlesServer";

const prod = (id: number, paise: number) => ({
    id, name: `P${id}`, sku: `S${id}`, slug: null, isActive: true, stock: 50, reserved: 0,
    allowBackorder: false, savedSalePricePaise: paise, barcodeManualPaise: null, mrpPaise: paise,
    effectiveSalePricePaise: paise, weightGrams: null, lengthCm: null, breadthCm: null, heightCm: null,
    unit: { code: "PCS" }, gstRate: { rate: 0 }, group: null,
});
const bundleRow = {
    id: 7, productId: 100, discountType: "FIXED", discountValue: 100, minKeepPercent: 80,
    isActive: true, notes: "", product: { id: 100, name: "CCTV Set", sku: "K1", isActive: true },
    lines: [
        { productId: 1, qty: 4, isMandatory: true, minQty: 4, sortOrder: 0, product: prod(1, 1000_00) },
        { productId: 2, qty: 1, isMandatory: true, minQty: 1, sortOrder: 1, product: prod(2, 1000_00) },
    ],
};
const fakeDb = {
    invBundle: {
        findMany: async ({ where }: { where: { productId?: { in: number[] }; id?: { in: number[] } } }) =>
            (where.productId?.in ?? []).includes(100) || (where.id?.in ?? []).includes(7) ? [bundleRow] : [],
    },
    orgDefaults: { findFirst: async () => null, findUnique: async () => null },
} as never;

const line = (productId: number, quantity: number) =>
    ({ productId, quantity, unitPrice: 1000, taxRate: 0, kitGroupId: "k1", bundleId: 7 });

test("deriveKitSetCount takes the most sets any line covers", () => {
    const def = { lines: [{ productId: 1, qty: 4 }, { productId: 2, qty: 1 }] } as never;
    assert.equal(deriveKitSetCount(def, [{ productId: 1, quantity: 8 }, { productId: 2, quantity: 2 }]), 2);
    assert.equal(deriveKitSetCount(def, [{ productId: 1, quantity: 8 }, { productId: 2, quantity: 1 }]), 2);
    assert.equal(deriveKitSetCount(def, [{ productId: 2, quantity: 0 }]), 1);
});

test("a client snapshot cannot raise the bundle discount", async () => {
    const forged = { version: 1 as const, kits: [{
        kitGroupId: "k1", bundleId: 7, bundleProductId: 100, bundleName: "x", setCount: 1,
        discountType: "FIXED" as const, discountValue: 99999, minKeepPercent: 0, fullSumIncl: 5000,
        origDiscountIncl: 4999, lines: [],
    }] };
    const res = await resolveAndValidateBundleLines(fakeDb, [line(1, 4), line(2, 1)], forged);
    const total = res.lines.reduce((s, l) => s + l.bundleDiscountAmt, 0);
    assert.equal(Math.round(total), 100);
});

test("two sets on one bill get two sets' discount", async () => {
    const res = await resolveAndValidateBundleLines(fakeDb, [line(1, 8), line(2, 2)], null);
    const total = res.lines.reduce((s, l) => s + l.bundleDiscountAmt, 0);
    assert.equal(Math.round(total), 200);
});

test("a trusted (saved) kit stays frozen", async () => {
    const saved = { version: 1 as const, kits: [{
        kitGroupId: "k1", bundleId: 7, bundleProductId: 100, bundleName: "CCTV Set", setCount: 1,
        discountType: "FIXED" as const, discountValue: 50, minKeepPercent: 80, fullSumIncl: 5000,
        origDiscountIncl: 50, lines: [
            { productId: 1, fullQty: 4, isMandatory: true, minQty: 4, unitPriceIncl: 1000, taxRate: 0, origBundleDiscountIncl: 40, origBundleDiscountExcl: 40 },
            { productId: 2, fullQty: 1, isMandatory: true, minQty: 1, unitPriceIncl: 1000, taxRate: 0, origBundleDiscountIncl: 10, origBundleDiscountExcl: 10 },
        ],
    }] };
    const res = await resolveAndValidateBundleLines(fakeDb, [line(1, 4), line(2, 1)], null, saved);
    const total = res.lines.reduce((s, l) => s + l.bundleDiscountAmt, 0);
    assert.equal(Math.round(total), 50);
});
