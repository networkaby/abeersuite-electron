import { test } from "node:test";
import assert from "node:assert/strict";
import { agreementRun, lockUptoOf } from "./bankReconAgreement";

test("quiet days after the last entry may be locked up to To / today", () => {
    // Paid 25,000 on 23-Nov, bank shows it, nothing since; checked on 7-Dec.
    const run = agreementRun({
        fromIso: "2026-11-23",
        opening: { amount: 26907, date: "2026-04-01" },
        books: [{ date: "2026-11-23", net: -25000 }],
        periodBooks: [{ date: "2026-11-23", ticked: true }],
        statement: [{ date: "2026-11-23", balance: 1907, ticked: true }],
    });
    assert.equal(run.agreedThrough, "2026-11-23");
    assert.equal(lockUptoOf({ ...run, capIso: "2026-12-07" }), "2026-12-07");
});

test("a book entry the bank has not shown stops it the day before", () => {
    const breakAt = { date: "2026-11-25", gap: 0, unticked: 1 };
    assert.equal(lockUptoOf({ agreedThrough: "2026-11-23", breakAt, capIso: "2026-12-07" }), "2026-11-24");
});

test("no agreed day offers nothing", () => {
    assert.equal(lockUptoOf({ agreedThrough: null, breakAt: null, capIso: "2026-12-07" }), null);
});

test("a To behind the agreed run never pulls it back", () => {
    assert.equal(lockUptoOf({ agreedThrough: "2026-11-23", breakAt: null, capIso: "2026-11-20" }), "2026-11-23");
});
