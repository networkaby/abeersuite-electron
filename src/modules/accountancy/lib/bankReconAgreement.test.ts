import { test } from "node:test";
import assert from "node:assert/strict";
import { agreementRun, lockUptoOf } from "./bankReconAgreement";

test("quiet days after the last entry carry the lock to the statement's end", () => {
    // Paid 25,000 on 23-Nov, bank shows it; statement taken on 25-Nov.
    const run = agreementRun({
        fromIso: "2026-11-23",
        opening: { amount: 26907, date: "2026-04-01" },
        books: [{ date: "2026-11-23", net: -25000 }],
        periodBooks: [{ date: "2026-11-23", ticked: true }],
        statement: [{ date: "2026-11-23", balance: 1907, ticked: true }],
    });
    assert.equal(run.agreedThrough, "2026-11-23");
    assert.equal(lockUptoOf({ ...run, coverThrough: "2026-11-25", capIso: "2026-12-07" }), "2026-11-25");
});

test("never past the screen's To or today", () => {
    assert.equal(lockUptoOf({ agreedThrough: "2026-11-23", breakAt: null, coverThrough: "2026-11-30", capIso: "2026-11-27" }), "2026-11-27");
});

test("a book entry the bank has not shown stops it the day before", () => {
    const breakAt = { date: "2026-11-25", gap: 0, unticked: 1 };
    assert.equal(lockUptoOf({ agreedThrough: "2026-11-23", breakAt, coverThrough: "2026-11-30", capIso: "2026-12-07" }), "2026-11-24");
});

test("no agreed day, or no statement cover, changes nothing", () => {
    assert.equal(lockUptoOf({ agreedThrough: null, breakAt: null, coverThrough: "2026-11-30", capIso: "2026-12-07" }), null);
    assert.equal(lockUptoOf({ agreedThrough: "2026-11-23", breakAt: null, coverThrough: null, capIso: "2026-12-07" }), "2026-11-23");
});

test("a cover behind the agreed run never pulls it back", () => {
    assert.equal(lockUptoOf({ agreedThrough: "2026-11-23", breakAt: null, coverThrough: "2026-11-20", capIso: "2026-12-07" }), "2026-11-23");
});
