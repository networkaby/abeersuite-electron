// Unit tests: server-side bill maths. Run with `pnpm test:unit`.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
    calcLineTotals, calcVoucherTotals, exactLineRate, resolveShippingGstRate,
    shippingGrossFromNet, shippingTaxFromGross, shippingRateFromSaved, cleanShippingGstRate,
    chargeRowFromTyped, withChargeGst,
} from "./voucherMath";

test("line: qty x rate, % discount, then GST", () => {
    // 2 x 100 = 200, 10% off = 20, taxable 180, 18% = 32.40
    assert.deepEqual(
        calcLineTotals({ quantity: 2, rate: 100, discountPct: 10, discountAmt: 0, taxRate: 18 }),
        { discountAmt: 20, taxAmount: 32.4, amount: 212.4 },
    );
});

test("line: a typed ₹ discount wins over %", () => {
    const r = calcLineTotals({ quantity: 1, rate: 100, discountPct: 50, discountAmt: 5, taxRate: 0 });
    assert.equal(r.discountAmt, 5);
    assert.equal(r.amount, 95);
});

test("line: GST-inclusive price ₹2100 @18% comes back to ₹2100", () => {
    const r = calcLineTotals({ quantity: 1, rate: 2100 / 1.18, discountPct: 0, discountAmt: 0, taxRate: 18 });
    assert.equal(r.amount, 2100);
});

test("voucher totals: shipping, discount, round-off, charges", () => {
    const t = calcVoucherTotals([{ amount: 212.4, taxAmount: 32.4 }, { amount: 95, taxAmount: 0 }], 50, 7.4, 0, 10);
    assert.deepEqual(t, { subtotal: 307.4, taxAmount: 32.4, totalAmount: 360 });
});

test("exactLineRate rebuilds the unrounded rate from the saved amount", () => {
    // 60 x ₹20 incl 18% -> saved amount 1200
    const rate = exactLineRate({ quantity: 60, rate: 16.95, amount: 1200, taxRate: 18 });
    const back = calcLineTotals({ quantity: 60, rate, discountPct: 0, discountAmt: 0, taxRate: 18 });
    assert.equal(back.amount, 1200);
    assert.equal(exactLineRate({ quantity: 0, rate: 16.95, amount: 0, taxRate: 18 }), 16.95);
});

test("shipping GST: >50% group wins, else the highest rate", () => {
    assert.equal(resolveShippingGstRate([]), 0);
    assert.equal(resolveShippingGstRate([{ value: 600, taxRate: 5 }, { value: 400, taxRate: 18 }]), 5);
    assert.equal(resolveShippingGstRate([{ value: 500, taxRate: 5 }, { value: 500, taxRate: 18 }]), 18);
});

test("office shipping GST: 500 at 18% is 590 with 90 GST, and reads back as 18", () => {
    assert.equal(shippingGrossFromNet(500, 18), 590);
    assert.equal(shippingTaxFromGross(590, 18), 90);
    assert.equal(shippingRateFromSaved(590, 90), 18);
    // An odd amount round-trips too.
    assert.equal(shippingGrossFromNet(333, 18), 392.94);
    assert.equal(shippingTaxFromGross(392.94, 18), 59.94);
    assert.equal(shippingRateFromSaved(392.94, 59.94), 18);
    // POS ₹100 at 18% saves 15.25 — a hair under the slab, snapped back.
    assert.equal(shippingRateFromSaved(100, 15.25), 18);
    // No GST saved, or no shipping → 0.
    assert.equal(shippingRateFromSaved(500, 0), 0);
    assert.equal(shippingTaxFromGross(0, 18), 0);
    assert.equal(shippingTaxFromGross(500, 0), 0);
});
test("office shipping GST: a bad rate is refused", () => {
    assert.equal(cleanShippingGstRate(18), 18);
    assert.equal(cleanShippingGstRate("5"), 5);
    assert.equal(cleanShippingGstRate(-1), null);
    assert.equal(cleanShippingGstRate(101), null);
    assert.equal(cleanShippingGstRate("abc"), null);
    assert.equal(cleanShippingGstRate(undefined), null);
});

test("charge row: 10,000 before GST at 18% carries 1,800, total 11,800", () => {
    assert.deepEqual(chargeRowFromTyped(10000, 18, false), { net: 10000, tax: 1800, total: 11800 });
});

test("charge row: inclusive total always comes back to the paisa", () => {
    for (const typed of [100, 11800, 999.99, 1, 0.5, 12345.67, -50]) {
        for (const rate of [5, 12, 18, 28, 40]) {
            const r = chargeRowFromTyped(typed, rate, true);
            assert.equal(r.total, typed, `${typed} @ ${rate}%`);
            // The server, sent the typed total with taxIncluded, posts the same.
            const s = withChargeGst({ accountId: 1, amount: typed, taxRate: rate, taxIncluded: true });
            assert.equal(Math.round((s.amount + (s.taxAmount ?? 0)) * 100) / 100, typed, `server ${typed} @ ${rate}%`);
            assert.equal(s.taxAmount, r.tax);
        }
    }
});

test("charge row: no GST leaves the amount alone", () => {
    assert.deepEqual(chargeRowFromTyped(500, 0, true), { net: 500, tax: 0, total: 500 });
});

test("withChargeGst: rebuilds GST from the rate, drops a browser figure", () => {
    assert.deepEqual(withChargeGst({ accountId: 1, amount: 1000, taxRate: 18, taxAmount: 5 }), { accountId: 1, amount: 1000, taxRate: 18, taxAmount: 180 });
    assert.deepEqual(withChargeGst({ accountId: 1, amount: 1000, taxAmount: 5 }), { accountId: 1, amount: 1000 });
    assert.deepEqual(withChargeGst({ accountId: 1, amount: 1000, taxRate: 18 }, false), { accountId: 1, amount: 1000 });
    assert.deepEqual(withChargeGst({ accountId: 1, amount: 1000, taxRate: 900 }), { accountId: 1, amount: 1000 });
});

test("charge row: ₹100 incl. 18% splits 84.75 + 15.25", () => {
    assert.deepEqual(chargeRowFromTyped(100, 18, true), { net: 84.75, tax: 15.25, total: 100 });
});
