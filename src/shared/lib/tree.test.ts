// Unit tests: three-state tree ticks. Run with `pnpm test:unit`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { toggleTreeTick, treeTicks } from "./tree";

// 1 CCTV > 2 Cameras > (3 Bullet, 4 Dome), 1 > 5 Recorders; 6 Mouse;
// 8 sits under a parent (7) that is not in the list.
const rows = [
    { id: 1, parentId: null }, { id: 2, parentId: 1 }, { id: 3, parentId: 2 }, { id: 4, parentId: 2 },
    { id: 5, parentId: 1 }, { id: 6, parentId: null }, { id: 8, parentId: 7 },
];
const states = (picked: number[]) => Object.fromEntries([...treeTicks(rows, picked)].map(([id, t]) => [id, t.state]));

test("a picked parent ticks its children; a picked child puts a dash on its parents", () => {
    assert.deepEqual(states([2]), { 1: "some", 2: "all", 3: "all", 4: "all", 5: "none", 6: "none", 8: "none" });
    assert.deepEqual(states([3]), { 1: "some", 2: "some", 3: "all", 4: "none", 5: "none", 6: "none", 8: "none" });
    assert.deepEqual(treeTicks(rows, [3]).get(1), { state: "some", picked: 1, total: 3 });
});

test("none -> all, some -> all, all -> none", () => {
    assert.deepEqual(toggleTreeTick(rows, [], 2), [2]);
    assert.deepEqual(toggleTreeTick(rows, [3], 2), [2]);
    assert.deepEqual(toggleTreeTick(rows, [2], 2), []);
});

test("unticking one child of a full parent leaves its other children", () => {
    assert.deepEqual(toggleTreeTick(rows, [1], 3), [4, 5]);
});

test("ticking the last child folds into the parent, up to the top", () => {
    assert.deepEqual(toggleTreeTick(rows, [3, 5], 4), [1]);
});

test("a row whose parent is missing can still be picked; a loop never hangs", () => {
    assert.deepEqual(toggleTreeTick(rows, [6], 8), [6, 8]);
    const loop = [{ id: 1, parentId: 2 }, { id: 2, parentId: 1 }];
    assert.equal(treeTicks(loop, [1]).get(1)?.state, "none");
    assert.deepEqual(toggleTreeTick(loop, [], 1), []);
});
