import { test } from "node:test";
import assert from "node:assert/strict";
import { heldByTick } from "./receivedTick";

test("nobody asked: the workflow sends as before", () => {
    assert.equal(heldByTick("wa", "REPAIR_RECEIVED", undefined), false);
    assert.equal(heldByTick("email", "REPAIR_RECEIVED", undefined), false);
});

test("unticked: Repair received goes on no channel", () => {
    assert.equal(heldByTick("wa", "REPAIR_RECEIVED", false), true);
    assert.equal(heldByTick("email", "REPAIR_RECEIVED", false), true);
});

test("ticked: the tick sends the WhatsApp, so the workflow does not repeat it", () => {
    assert.equal(heldByTick("wa", "REPAIR_RECEIVED", true), true);
    assert.equal(heldByTick("email", "REPAIR_RECEIVED", true), false);
});

test("any other template goes whatever the tick says", () => {
    for (const tick of [undefined, true, false]) {
        assert.equal(heldByTick("wa", "CUSTOM_abc", tick), false);
        assert.equal(heldByTick("email", "REPAIR_READY", tick), false);
        assert.equal(heldByTick("wa", null, tick), false);
    }
});
