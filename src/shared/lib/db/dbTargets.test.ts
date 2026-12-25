import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { isDbId, namedPrimary, standbysOf } from "./dbTargets";
import { copyRunning, copyTimes } from "./dbSwitch.server";

const saved = { ...process.env };
beforeEach(() => {
    for (const k of Object.keys(process.env)) if (/^(DATABASE_URL|DIRECT_URL)|DB_PRIMARY/.test(k)) delete process.env[k];
    for (const n of [1, 2, 3]) process.env[`DATABASE_URL_${n}`] = `postgresql://u@h${n}/d`;
});
afterEach(() => {
    process.env = { ...saved };
});

test("the named database is primary and every other one is a standby", () => {
    process.env.NEXT_PUBLIC_DB_PRIMARY = "db3";
    assert.equal(namedPrimary(), "DB3");
    assert.deepEqual(standbysOf("DB3").map((t) => t.id), ["DB1", "DB2"]);
    assert.equal(isDbId("DB4"), false);
});

test("without DB3's keys nothing changes: DB1 + DB2 as before", () => {
    delete process.env.DATABASE_URL_3;
    process.env.NEXT_PUBLIC_DB_PRIMARY = "DB3";
    assert.equal(namedPrimary(), "DB1");
    assert.deepEqual(standbysOf("DB1").map((t) => t.id), ["DB2"]);
});

test("each standby has its own copy times; the old single-standby columns still show", () => {
    const at = new Date("2026-12-24T17:00:00Z");
    const old = { copy_started_at: at, copy_into: "DB2", copy_file: null, copied_at: at, copy_failed_at: null };
    assert.equal(copyTimes(old, "DB2").copiedAt, at.toISOString());
    assert.equal(copyTimes(old, "DB3").copiedAt, null);
    const row = { ...old, copies: { DB3: { startedAt: "2026-12-25T12:00:00Z" } } };
    assert.equal(copyRunning(copyTimes(row, "DB3"), new Date("2026-12-25T12:30:00Z")), true);
    assert.equal(copyRunning(copyTimes(row, "DB3"), new Date("2026-12-25T15:00:00Z")), false);
    assert.equal(copyTimes(row, "DB2").copiedAt, at.toISOString());
});
