// Unit tests: Virtual Product Bundles domain math. Run with `pnpm test:unit`.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
    buildVoucherBundleSnapshotKit,
    computeBundleAvailability,
    computeBundlePricing,
    computeKitReturnClawBack,
    evaluateBundleRuleForLines,
    groupPrintLinesByBundle,
    groupThermalReceiptLinesByBundle,
    splitBundleDiscountProportional,
    withComputedBundleProducts,
    type BundleDefinitionDTO,
} from "./bundles";

function sampleCctvBundle(): BundleDefinitionDTO {
    return {
        id: 10,
        productId: 900,
        productName: "4-Cam CCTV Full Set",
        productSku: "BUN-CCTV-4",
        discountType: "FIXED",
        discountValue: 1500, // 10% off 15,000
        minKeepPercent: 80,
        isActive: true,
        lines: [
            { productId: 1, name: "Camera", qty: 4, isMandatory: true, minQty: 2, unitPriceIncl: 1000, taxRate: 18, stock: 20, reserved: 2, weightKg: 0.4 },
            { productId: 2, name: "DVR", qty: 1, isMandatory: true, minQty: 1, unitPriceIncl: 5000, taxRate: 18, stock: 5, reserved: 0, weightKg: 1.5 },
            { productId: 3, name: "HDD", qty: 1, isMandatory: false, minQty: 0, unitPriceIncl: 3000, taxRate: 18, stock: 8, reserved: 3, weightKg: 0.7 },
            { productId: 4, name: "Cable", qty: 1, isMandatory: false, minQty: 0, unitPriceIncl: 2000, taxRate: 18, stock: 12, reserved: 0, weightKg: 1.0 },
            { productId: 5, name: "PSU", qty: 1, isMandatory: false, minQty: 0, unitPriceIncl: 1000, taxRate: 18, stock: 3, reserved: 0, weightKg: 0.3 },
        ],
    };
}

test("bundle availability: min floor((stock - reserved) / qty)", () => {
    const def = sampleCctvBundle();
    // Cam: floor((20-2)/4)=4, DVR: 5/1=5, HDD: (8-3)/1=5, Cable: 12, PSU: 3 -> limiting is PSU (id=5, sets=3)
    const avail = computeBundleAvailability(def.lines);
    assert.deepEqual(avail, { availableSets: 3, inStock: true, limitingProductId: 5 });

    // Oversold component (reserved > stock) clamps to 0 without going negative
    const stockMap = new Map<number, { stock: number; reserved: number }>([
        [1, { stock: 20, reserved: 2 }],
        [2, { stock: 2, reserved: 4 }],
        [3, { stock: 8, reserved: 0 }],
        [4, { stock: 12, reserved: 0 }],
        [5, { stock: 10, reserved: 0 }],
    ]);
    assert.deepEqual(computeBundleAvailability(def.lines, stockMap), {
        availableSets: 0,
        inStock: false,
        limitingProductId: 2,
    });
});

test("bundle pricing: FIXED and PERCENT discounts", () => {
    const fixedDef = sampleCctvBundle();
    const s1 = computeBundlePricing(fixedDef);
    assert.equal(s1.componentSumIncl, 15000);
    assert.equal(s1.discountIncl, 1500);
    assert.equal(s1.bundlePriceIncl, 13500);
    assert.equal(s1.effectivePercent, 10);
    assert.equal(s1.totalWeightKg, 5.1);

    const pctDef = { ...fixedDef, discountType: "PERCENT" as const, discountValue: 12 };
    const s2 = computeBundlePricing(pctDef);
    assert.equal(s2.discountIncl, 1800);
    assert.equal(s2.bundlePriceIncl, 13200);
});

test("proportional split puts rounding remainder cleanly on last active line", () => {
    const lines = [
        { productId: 1, grossIncl: 100, grossExcl: 84.75, taxRate: 18 },
        { productId: 2, grossIncl: 100, grossExcl: 84.75, taxRate: 18 },
        { productId: 3, grossIncl: 100, grossExcl: 84.75, taxRate: 18 },
    ];
    const split = splitBundleDiscountProportional(lines, 10);
    const totalShare = Number((split[0].shareIncl + split[1].shareIncl + split[2].shareIncl).toFixed(2));
    assert.equal(totalShare, 10);
    assert.equal(split[0].shareIncl, 3.33);
    assert.equal(split[1].shareIncl, 3.33);
    assert.equal(split[2].shareIncl, 3.34);
});

test("live bundle rule: keeps proportional discount >= minKeepPercent with mandatory, breaks otherwise", () => {
    const def = sampleCctvBundle();
    const snap = buildVoucherBundleSnapshotKit("kit-1", def, 1);

    // Full kit -> 1500 discount
    const full = evaluateBundleRuleForLines(snap, [
        { productId: 1, qty: 4 },
        { productId: 2, qty: 1 },
        { productId: 3, qty: 1 },
        { productId: 4, qty: 1 },
        { productId: 5, qty: 1 },
    ]);
    assert.equal(full.isValid, true);
    assert.equal(full.allowedDiscountIncl, 1500);

    // Drop PSU (1,000) -> 14,000 / 15,000 = 93.33% >= 80%, mandatory Cam>=2 & DVR>=1 -> valid, 1,400 off
    const dropPsu = evaluateBundleRuleForLines(snap, [
        { productId: 1, qty: 4 },
        { productId: 2, qty: 1 },
        { productId: 3, qty: 1 },
        { productId: 4, qty: 1 },
    ]);
    assert.equal(dropPsu.isValid, true);
    assert.equal(dropPsu.allowedDiscountIncl, 1400);

    // Drop PSU + Cable -> 12,000 / 15,000 = 80.00% >= 80% -> valid, 1,200 off
    const atBoundary = evaluateBundleRuleForLines(snap, [
        { productId: 1, qty: 4 },
        { productId: 2, qty: 1 },
        { productId: 3, qty: 1 },
    ]);
    assert.equal(atBoundary.isValid, true);
    assert.equal(atBoundary.allowedDiscountIncl, 1200);

    // Drop HDD + PSU -> 11,000 / 15,000 = 73.33% < 80% -> breaks!
    const belowPct = evaluateBundleRuleForLines(snap, [
        { productId: 1, qty: 4 },
        { productId: 2, qty: 1 },
        { productId: 4, qty: 1 },
    ]);
    assert.equal(belowPct.isValid, false);
    assert.equal(belowPct.allowedDiscountIncl, 0);

    // Mandatory Camera reduced below minQty (1 < 2), even though total value is 12,000 (80%) -> breaks!
    const belowMandatory = evaluateBundleRuleForLines(snap, [
        { productId: 1, qty: 1 },
        { productId: 2, qty: 1 },
        { productId: 3, qty: 1 },
        { productId: 4, qty: 1 },
        { productId: 5, qty: 1 },
    ]);
    assert.equal(belowMandatory.isValid, false);
    assert.equal(belowMandatory.allowedDiscountIncl, 0);

    // Adding extra Cam beyond fullQty (6 instead of 4) keeps discount capped at full set's 1,500
    const extraCam = evaluateBundleRuleForLines(snap, [
        { productId: 1, qty: 6 },
        { productId: 2, qty: 1 },
        { productId: 3, qty: 1 },
        { productId: 4, qty: 1 },
        { productId: 5, qty: 1 },
    ]);
    assert.equal(extraCam.isValid, true);
    assert.equal(extraCam.allowedDiscountIncl, 1500);
});

test("return claw-back: proportional return = 0, breaking return claws back kept discount, final return restores it", () => {
    const def = sampleCctvBundle();
    const snap = buildVoucherBundleSnapshotKit("kit-1", def, 1);

    const baseSold = snap.lines.map((l) => ({
        productId: l.productId,
        soldQty: l.fullQty,
        origBundleDiscountExcl: l.origBundleDiscountExcl,
        taxRate: l.taxRate,
    }));

    // Step 1: Return PSU (optional, 1000) -> remaining 14,000 (93.33% >= 80%) -> 0 claw-back
    const step1 = computeKitReturnClawBack({
        snapshot: snap,
        linesAfterReturn: baseSold.map((l) => ({
            ...l,
            keptAfterQty: l.productId === 5 ? 0 : l.soldQty,
        })),
        priorClawBackIncl: 0,
    });
    assert.equal(step1.bundleBroken, false);
    assert.equal(step1.netAdjustmentIncl, 0);

    // Step 2: Now return HDD (3000) too -> remaining 11,000 (73.33% < 80%) -> kept items (11,000) had enjoyed 1,100 discount!
    const step2 = computeKitReturnClawBack({
        snapshot: snap,
        linesAfterReturn: baseSold.map((l) => ({
            ...l,
            keptAfterQty: l.productId === 5 || l.productId === 3 ? 0 : l.soldQty,
        })),
        priorClawBackIncl: 0,
    });
    assert.equal(step2.bundleBroken, true);
    assert.ok(Math.abs(step2.netAdjustmentIncl - 1100) <= 0.03);

    // Step 3: Later return ALL remaining items (keptAfterQty = 0) -> restores prior claw-back so 100% paid is refunded!
    const step3 = computeKitReturnClawBack({
        snapshot: snap,
        linesAfterReturn: baseSold.map((l) => ({ ...l, keptAfterQty: 0 })),
        priorClawBackIncl: step2.targetCumClawBackIncl,
    });
    assert.equal(step3.bundleBroken, false);
    assert.equal(step3.targetCumClawBackIncl, 0);
    assert.equal(step3.netAdjustmentIncl, -step2.targetCumClawBackIncl);
});

test("groupPrintLinesByBundle formats HEADING vs SET_ONLY cleanly", () => {
    const items = [
        { name: "Mouse", qty: 1, amount: 500, taxAmount: 76.27, kitGroupId: null, bundleName: null },
        { name: "Camera", qty: 4, amount: 3600, taxAmount: 549.15, taxRate: 18, bundleDiscountAmt: 338.98, kitGroupId: "k1", bundleName: "CCTV Set" },
        { name: "DVR", qty: 1, amount: 4500, taxAmount: 686.44, taxRate: 18, bundleDiscountAmt: 423.73, kitGroupId: "k1", bundleName: "CCTV Set" },
    ];

    const heading = groupPrintLinesByBundle(items, "HEADING");
    assert.equal(heading.length, 2);
    assert.equal(heading[0].kind, "SINGLE");
    assert.equal(heading[1].kind, "BUNDLE_HEADING");
    if (heading[1].kind === "BUNDLE_HEADING") {
        assert.equal(heading[1].bundleName, "CCTV Set");
        assert.equal(heading[1].items.length, 2);
        assert.equal(heading[1].bundleNetTotal, 8100);
    }

    const setOnly = groupPrintLinesByBundle(items, "SET_ONLY");
    assert.equal(setOnly.length, 2);
    assert.equal(setOnly[1].kind, "BUNDLE_SET");
    if (setOnly[1].kind === "BUNDLE_SET") {
        assert.equal(setOnly[1].bundleName, "CCTV Set");
        assert.equal(setOnly[1].qty, 1);
        assert.equal(setOnly[1].amount, 8100);
    }
});

test("withComputedBundleProducts computes live stock and dynamic prices for bundle rows", () => {
    const computed = withComputedBundleProducts([
        { id: 1, stock: 10, reserved: 2, effectiveSalePricePaise: 100000, pricePaise: 100000, mrpPaise: 120000, bundle: null },
        { id: 2, stock: 5, reserved: 0, effectiveSalePricePaise: 500000, pricePaise: 500000, mrpPaise: 550000, bundle: null },
        {
            id: 99,
            stock: null,
            reserved: 0,
            effectiveSalePricePaise: null,
            pricePaise: null,
            mrpPaise: null,
            bundle: {
                id: 1,
                discountType: "FIXED",
                discountValue: 500,
                minKeepPercent: 80,
                isActive: true,
                lines: [
                    { productId: 1, qty: 2, isMandatory: true, minQty: 1, sortOrder: 0 },
                    { productId: 2, qty: 1, isMandatory: true, minQty: 1, sortOrder: 1 },
                ],
            },
        },
    ]);

    const b = computed.find((p) => p.id === 99)!;
    // floor((10-2)/2) = 4 sets, floor(5/1) = 5 -> min 4 sets
    assert.equal(b.stock, 4);
    // 2*1000 + 5000 = 7000; -500 = 6500
    assert.equal(b.effectiveSalePricePaise, 650000);
    assert.equal(b.pricePaise, 650000);
    assert.equal(b.mrpPaise, 700000);
});

test("groupThermalReceiptLinesByBundle maps description/quantity cleanly for A4 and thermal renderers", () => {
    const lines = [
        { description: "Camera", quantity: 4, amount: 3600, taxAmount: 549.15, taxRate: 18, bundleDiscountAmt: 338.98, kitGroupId: "k1", bundleName: "CCTV Set" },
        { description: "DVR", quantity: 1, amount: 4500, taxAmount: 686.44, taxRate: 18, bundleDiscountAmt: 423.73, kitGroupId: "k1", bundleName: "CCTV Set" },
        { description: "HDMI", quantity: 1, amount: 250, taxAmount: 38.14, taxRate: 18, kitGroupId: null, bundleName: null },
    ];
    const heading = groupThermalReceiptLinesByBundle(lines, "HEADING");
    assert.equal(heading.length, 2);
    assert.equal(heading[0].kind, "BUNDLE_HEADING");
    assert.equal(heading[1].kind, "SINGLE");

    const setOnly = groupThermalReceiptLinesByBundle(lines, "SET_ONLY");
    assert.equal(setOnly.length, 2);
    assert.equal(setOnly[0].kind, "BUNDLE_SET");
    if (setOnly[0].kind === "BUNDLE_SET") {
        assert.equal(setOnly[0].bundleName, "CCTV Set");
        assert.equal(setOnly[0].amount, 8100);
    }
});

test("claw-back incremental multi-return & cumulative refund parity + multi-kit isolation", () => {
    const def = sampleCctvBundle();
    const k1 = buildVoucherBundleSnapshotKit("kit-1", def, 1);
    const k2 = buildVoucherBundleSnapshotKit("kit-2", def, 1);

    // Scenario: customer paid 13,500 for k1 (15,000 - 1,500).
    // Suppose full DVR (5,000, net paid 4,500) is kept, and mandatory DVR rule breaks if returned.
    // Test 1: return PSU (paid 900) first -> still >= 80%, 0 claw-back.
    const r1 = computeKitReturnClawBack({
        snapshot: k1,
        linesAfterReturn: k1.lines.map((l) => ({
            productId: l.productId,
            soldQty: l.fullQty,
            origBundleDiscountExcl: l.origBundleDiscountExcl,
            taxRate: l.taxRate,
            keptAfterQty: l.productId === 5 ? 0 : l.fullQty,
        })),
        priorClawBackIncl: 0,
    });
    assert.equal(r1.bundleBroken, false);
    assert.equal(r1.netAdjustmentIncl, 0);

    // Test 2: return 1 Cable (paid 1,800) with HDD & DVR & Cam remaining: wait drop Cable+PSU -> 12,000 (80% valid!).
    // Drop Cable+PSU+HDD -> remaining Cam(4,000)+DVR(5,000)=9,000 (60% < 80%): claw-back on kept Cam+DVR (~900) deducted from HDD refund (2,700 -> net ~1,800).
    const r2 = computeKitReturnClawBack({
        snapshot: k1,
        linesAfterReturn: k1.lines.map((l) => ({
            productId: l.productId,
            soldQty: l.fullQty,
            origBundleDiscountExcl: l.origBundleDiscountExcl,
            taxRate: l.taxRate,
            keptAfterQty: l.productId === 1 || l.productId === 2 ? l.fullQty : 0,
        })),
        priorClawBackIncl: r1.targetCumClawBackIncl,
    });
    assert.equal(r2.bundleBroken, true);
    assert.ok(r2.netAdjustmentIncl > 800 && r2.netAdjustmentIncl < 950);

    // Test 3: Suppose customer now returns ALL remaining Cam+DVR (keptAfterQty = 0 across k1):
    // priorClawBackIncl is restored so cumulative refund across r1+r2+r3 equals full 13,500!
    const r3 = computeKitReturnClawBack({
        snapshot: k1,
        linesAfterReturn: k1.lines.map((l) => ({
            productId: l.productId,
            soldQty: l.fullQty,
            origBundleDiscountExcl: l.origBundleDiscountExcl,
            taxRate: l.taxRate,
            keptAfterQty: 0,
        })),
        priorClawBackIncl: r2.targetCumClawBackIncl,
    });
    assert.equal(r3.targetCumClawBackIncl, 0);
    assert.equal(r3.netAdjustmentIncl, -r2.targetCumClawBackIncl);

    // Multi-kit isolation: kit-2 kept intact has 0 claw-back even when kit-1 breaks
    const rK2 = computeKitReturnClawBack({
        snapshot: k2,
        linesAfterReturn: k2.lines.map((l) => ({
            productId: l.productId,
            soldQty: l.fullQty,
            origBundleDiscountExcl: l.origBundleDiscountExcl,
            taxRate: l.taxRate,
            keptAfterQty: l.fullQty,
        })),
        priorClawBackIncl: 0,
    });
    assert.equal(rK2.bundleBroken, false);
    assert.equal(rK2.netAdjustmentIncl, 0);

    // Refusal scenario check: returning only PSU (900) when DVR was removed? Wait: return only 1 Camera (net 900) which breaks minQty=2 (while 14,000 remains):
    // 14,000 - 1,000 = 13,000 worth kept enjoys ~1,400 discount -> clawBack ~1,400 > 900 item refund => net <= 0 (server refuses)!
    const rLowRefund = computeKitReturnClawBack({
        snapshot: k1,
        linesAfterReturn: k1.lines.map((l) => ({
            productId: l.productId,
            soldQty: l.fullQty,
            origBundleDiscountExcl: l.origBundleDiscountExcl,
            taxRate: l.taxRate,
            keptAfterQty: l.productId === 1 ? 1 : l.fullQty, // dropped 3 cameras (net ~2700), or drop PSU(900) when minKeepPercent=95
        })),
        priorClawBackIncl: 0,
    });
    assert.equal(rLowRefund.bundleBroken, true);
    assert.ok(rLowRefund.netAdjustmentIncl > 1000, "claw-back exceeds partial item refund if broken");
});
