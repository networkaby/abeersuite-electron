import assert from "node:assert/strict";
import { test } from "node:test";
import { shareFor } from "./shareFor";

test("callers in the same second share one read; the next second reads again", async () => {
    let clock = 0, reads = 0;
    const get = shareFor(1000, async () => ++reads, () => clock);
    assert.deepEqual(await Promise.all([get(), get()]), [1, 1]);
    clock = 999;
    assert.equal(await get(), 1);
    clock = 1000;
    assert.equal(await get(), 2); // waits for the fresh answer, never the old one
});

test("a read still running is shared however long it takes", async () => {
    let clock = 0, reads = 0, done = (_: number) => {};
    const get = shareFor(1000, () => new Promise<number>((r) => { reads++; done = r; }), () => clock);
    const a = get();
    clock = 5000;
    const b = get();
    done(7);
    assert.deepEqual(await Promise.all([a, b]), [7, 7]);
    assert.equal(reads, 1);
});

test("a failed read is not kept", async () => {
    let reads = 0;
    const get = shareFor(1000, async () => { if (++reads === 1) throw new Error("db"); return reads; }, () => 0);
    await assert.rejects(get(), /db/);
    assert.equal(await get(), 2);
});
