import { test } from "node:test";
import assert from "node:assert/strict";
import { floorExclFromPaise, levelDiscountExcl } from "./priceFloor";

const line = { qty: 2, unitPrice: 100, bundleDisc: 0, costExcl: 80, pct: 5, floorExcl: null as number | null };

test("level discount: % of cost when there is room, or no lowest price", () => {
    assert.equal(levelDiscountExcl(line), 8);
    assert.equal(levelDiscountExcl({ ...line, floorExcl: 90 }), 8);
});

test("level discount: stops at the lowest price", () => {
    assert.equal(levelDiscountExcl({ ...line, floorExcl: 98 }), 4);
    assert.equal(levelDiscountExcl({ ...line, floorExcl: 100 }), 0);
    // A price already under the lowest price gets nothing, never a negative.
    assert.equal(levelDiscountExcl({ ...line, floorExcl: 110 }), 0);
});

test("level discount: a kit line's own discount lowers its price and its wall alike", () => {
    assert.equal(levelDiscountExcl({ ...line, bundleDisc: 20, floorExcl: 98 }), 4);
    assert.equal(levelDiscountExcl({ ...line, bundleDisc: 198 }), 2);
});

test("level discount: no cost or no % = 0", () => {
    assert.equal(levelDiscountExcl({ ...line, costExcl: null }), 0);
    assert.equal(levelDiscountExcl({ ...line, pct: 0 }), 0);
});

test("lowest price is tax-inclusive paise backed out to pre-tax", () => {
    assert.equal(floorExclFromPaise(11800, 18), 100);
    assert.equal(floorExclFromPaise(0, 18), null);
});
