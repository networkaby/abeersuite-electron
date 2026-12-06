// Unit tests: quick-reply text rules. Run with `pnpm test:unit`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { QUICK_REPLY_SHORTCUT_RE, fillQuickReply, firstNameOf, normaliseShortcut } from "./quickReplyText";

test("first name: a real name gives its first word; a number or fallback gives nothing", () => {
    assert.equal(firstNameOf("Rahul Sharma"), "Rahul");
    assert.equal(firstNameOf("  Akramul  "), "Akramul");
    assert.equal(firstNameOf("+91 98765 43210"), "");
    assert.equal(firstNameOf("9876543210"), "");
    assert.equal(firstNameOf(null), "");
});

test("{name} is filled, or dropped with its space when there is no name", () => {
    assert.equal(fillQuickReply("Hi {name}, we open at 10 AM.", "Rahul Sharma"), "Hi Rahul, we open at 10 AM.");
    assert.equal(fillQuickReply("Hi {name}, we open at 10 AM.", "+91 98765 43210"), "Hi, we open at 10 AM.");
    assert.equal(fillQuickReply("{name}, your repair is ready.", null), "Your repair is ready.");
    assert.equal(fillQuickReply("No name here.", "Rahul"), "No name here.");
});

test("shortcut: typed text is tidied, and only the allowed letters pass", () => {
    assert.equal(normaliseShortcut(" /Price List "), "price-list");
    assert.ok(QUICK_REPLY_SHORTCUT_RE.test("timing_2"));
    assert.ok(!QUICK_REPLY_SHORTCUT_RE.test("time@shop"));
    assert.ok(!QUICK_REPLY_SHORTCUT_RE.test(""));
});
