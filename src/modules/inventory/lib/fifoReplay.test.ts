import { test } from "node:test";
import assert from "node:assert/strict";
import { fifoSoldCost, type FifoRow } from "./fifoReplay";

const d = (iso: string) => new Date(`${iso}T00:00:00Z`);
let vid = 0;
const buy = (date: string, qty: number, rate: number): FifoRow => ({ date: d(date), voucherId: ++vid, type: "PURCHASE", inQty: qty, outQty: 0, rate });
const sell = (date: string, qty: number, type = "SALE"): FifoRow => ({ date: d(date), voucherId: ++vid, type, inQty: 0, outQty: qty, rate: 999 });
const ret = (date: string, qty: number): FifoRow => ({ date: d(date), voucherId: ++vid, type: "SALE_RETURN", inQty: qty, outQty: 0, rate: 999 });
const none = { qty: 0, rate: 0 };
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≠ ${b}`);

test("a sale takes the oldest pieces first", () => {
    const r = fifoSoldCost([buy("2026-01-01", 10, 100), buy("2026-01-05", 10, 120), sell("2026-01-10", 15)], none, d("2026-01-01"));
    near(r.unitCost, (10 * 100 + 5 * 120) / 15);
});

test("sales before the period use up old stock; the period pays for what is left", () => {
    const rows = [buy("2026-01-01", 10, 100), sell("2026-01-15", 10), buy("2026-02-01", 10, 130), sell("2026-02-10", 4)];
    near(fifoSoldCost(rows, none, d("2026-02-01")).unitCost, 130);
});

test("the opening lot is the oldest", () => {
    const r = fifoSoldCost([buy("2026-01-01", 10, 150), sell("2026-01-02", 5)], { qty: 5, rate: 90 }, d("2026-01-01"));
    near(r.unitCost, 90);
});

test("a sale return goes back at the cost it left at, never the selling rate", () => {
    const rows = [buy("2026-01-01", 5, 100), buy("2026-01-02", 5, 200), sell("2026-01-03", 5), ret("2026-01-04", 1), sell("2026-02-01", 2)];
    // Return puts 1 @100 on the front; the February sale = 1 @100 + 1 @200.
    near(fifoSoldCost(rows, none, d("2026-02-01")).unitCost, 150);
});

test("selling before the purchase is entered costs at that purchase", () => {
    const rows = [sell("2026-01-01", 5), buy("2026-01-03", 8, 200)];
    near(fifoSoldCost(rows, none, d("2026-01-01")).unitCost, 200);
});

test("oversold with no later purchase costs at the last known rate", () => {
    const rows = [buy("2026-01-01", 2, 80), sell("2026-01-05", 5)];
    near(fifoSoldCost(rows, none, d("2026-01-01")).unitCost, 80);
});

test("no sale in the period → FIFO cost of the stock on hand", () => {
    const rows = [buy("2026-01-01", 10, 100), sell("2026-01-02", 6), buy("2026-01-03", 4, 160)];
    // On hand: 4 @100 + 4 @160.
    near(fifoSoldCost(rows, none, d("2026-03-01")).unitCost, 130);
});

test("a purchase return uses stock but is not a sale", () => {
    const rows = [buy("2026-01-01", 10, 100), buy("2026-01-02", 10, 140), sell("2026-01-03", 10, "PURCHASE_RETURN"), sell("2026-01-04", 5, "POS")];
    near(fifoSoldCost(rows, none, d("2026-01-01")).unitCost, 140);
});

test("shipping comes from the same consumed purchases", () => {
    const a = buy("2026-01-01", 10, 100);
    const b = buy("2026-01-02", 10, 100);
    const ship = new Map([[`v${a.voucherId}`, 500], [`v${b.voucherId}`, 0]]);
    const r = fifoSoldCost([a, b, sell("2026-01-03", 15)], none, d("2026-01-01"), ship);
    near(r.shipCost, (10 * 5) / 15); // ₹5 on the first 10, ₹0 on the next 5
});

test("no history at all → opening rate, else no cost basis", () => {
    assert.deepEqual(fifoSoldCost([], { qty: 0, rate: 75 }, d("2026-01-01")), { unitCost: 75, fallback: "opening-rate", shipCost: 0 });
    assert.deepEqual(fifoSoldCost([], none, d("2026-01-01")), { unitCost: 0, fallback: "no-cost-basis", shipCost: 0 });
});
