import test from "node:test";
import assert from "node:assert/strict";
import { ALL_MOVES, STAGE_MOVES, canMove, movesFor, stageKind } from "./shopStageMoves";
import { DEFAULT_SHOP_PUBLISH_RULES, shopQualification } from "./shopQualification";

test("owner's button table, 2026-11-30", () => {
    assert.deepEqual(STAGE_MOVES.unpublished, ["slot", "start", "ready"]);
    assert.deepEqual(STAGE_MOVES.waiting, ["new", "slot", "draft", "flag"]);
    assert.deepEqual(STAGE_MOVES.touchup, ["new", "start", "slot", "draft", "ready", "flag"]);
    assert.deepEqual(STAGE_MOVES.draft, ["start", "touchup", "slot", "ready", "flag"]);
    assert.deepEqual(STAGE_MOVES.attention, ["slot", "start", "touchup", "draft", "ready"]);
    assert.deepEqual(STAGE_MOVES.ready, ["start", "touchup", "draft", "slot", "publish", "flag"]);
    assert.deepEqual(STAGE_MOVES.live, ["slot", "touchup", "hide", "flag"]);
    assert.deepEqual(STAGE_MOVES.pending, ["start", "touchup", "draft", "slot", "publish", "hide", "flag"]);
});

test("every stage has exactly one slot and only known moves", () => {
    for (const slots of Object.values(STAGE_MOVES)) {
        assert.equal(slots.filter((m) => m === "slot").length, 1);
        for (const m of slots) if (m !== "slot") assert.ok(ALL_MOVES.includes(m));
    }
});

test("Attention goes to Start, Touchup, Draft or Ready — nothing else", () => {
    assert.ok(canMove("attention", false, "start"));
    assert.ok(canMove("attention", false, "touchup"));
    assert.ok(canMove("attention", false, "draft"));
    assert.ok(canMove("attention", false, "ready"));
    assert.ok(!canMove("attention", false, "publish"));
    assert.ok(!canMove("attention", false, "new"));
});

test("a hidden product shows Unhide in place of Hide", () => {
    assert.deepEqual(movesFor("pending", true), ["start", "touchup", "draft", "slot", "publish", "unhide", "flag"]);
    assert.ok(canMove("pending", true, "unhide"));
    assert.ok(!canMove("pending", true, "hide"));
    assert.ok(!canMove("pending", false, "unhide"));
});

test("Published splits by live", () => {
    assert.equal(stageKind("PUBLISHED", true), "live");
    assert.equal(stageKind("PUBLISHED", false), "pending");
    assert.equal(stageKind("UNPUBLISHED", false), "unpublished");
    assert.equal(stageKind("TOUCHUP", false), "touchup");
});

test("hidden fails the shop check even with every rule met", () => {
    const full = { pricePaise: 100, imageUrl: "https://x/y.jpg", description: "ok" };
    assert.equal(shopQualification(full, DEFAULT_SHOP_PUBLISH_RULES).qualified, true);
    const q = shopQualification({ ...full, hidden: { by: "Asha", reason: "out of stock" } }, DEFAULT_SHOP_PUBLISH_RULES);
    assert.equal(q.qualified, false);
    assert.deepEqual(q.missing, ["Hidden by Asha — out of stock"]);
});
