import assert from "node:assert/strict";
import { test } from "node:test";
import { checkFact, normForCheck } from "./aiFactCheck";

const on = (page: string, value: string) => checkFact(normForCheck(page), "Spec", value) !== null;

test("a number inside a codec name is found", () => {
    const page = "Video Compression | AI Coding, Instastream, H.265, H.264+, H.264 | Audio | G.711a, G.711u, PCM";
    assert.ok(on(page, "H.265"));
    assert.ok(on(page, "Instastream, H.265, H.264+, H.264"));
    assert.ok(on(page, "G.711a, G.711u, PCM"));
    assert.ok(on("Instastream/H.265/Smart H.264&#x2B;/H.264 codec", "Instastream/H.265/Smart H.264+/H.264"));
});

test("a codec the page does not name is still refused", () => {
    assert.ok(!on("H.264 dual stream", "H.265"));
    assert.ok(!on("G.265", "H.265"));
});

test("part of a longer number is still refused", () => {
    assert.ok(!on("Weight .5 kg", "5 kg"));
    assert.ok(!on("Weight 1.5 kg", "5 kg"));
    assert.ok(!on("Speed 1999 Gbps", "999 Gbps"));
    assert.ok(!on("Price 999", "999 Gbps"));
});

test("plain numbers with units still pass", () => {
    assert.ok(on("Warranty 5 years", "5 Year"));
    assert.ok(on("4K @ 30 Hz HDMI", "4K @ 30 Hz"));
    assert.ok(on("Net wt approx. 5 kg", "approx. 5 kg"));
});

test("every codec of a list is checked, not only the first", () => {
    assert.ok(!on("H.265 | H.264", "H.265, H.266"));
});
