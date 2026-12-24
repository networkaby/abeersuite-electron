import assert from "node:assert/strict";
import { test } from "node:test";
import { mediaPlace, mediaView, readSides, threeDFileProblem, threeDReady, type ThreeDInput } from "./threeDReady";
import { PHOTO_KIND_KEYS } from "./photoChecklist";

const blank: ThreeDInput = {
    packType: null, form: "solid", sides: {}, sizeConfirmed: false, checked: false, modelVersion: null, have: [],
    packLengthMm: null, packWidthMm: null, packHeightMm: null, productLengthMm: null, productWidthMm: null, productHeightMm: null,
};
const photo = (...views: string[]) => views.map((view) => ({ view, type: "PHOTO" as const }));
const SIX = ["front", "back", "left", "right", "top", "bottom"];
const full: ThreeDInput = {
    ...blank, packType: "carton", sizeConfirmed: true,
    packLengthMm: 180, packWidthMm: 90, packHeightMm: 50, productLengthMm: 110, productWidthMm: 60, productHeightMm: 38,
    have: [...photo(...SIX, ...SIX.map((s) => `box_${s}`), "box_scale", "scale"), { view: "turn", type: "VIDEO" }],
};

test("every photo kind survives the split into subject + side", () => {
    for (const k of [...PHOTO_KIND_KEYS, "box_scale", "scale", "turn", "plug_a"]) assert.equal(mediaView(mediaPlace(k)), k);
    assert.equal(mediaView({ subject: null, side: null }), null);
});

test("status goes needed, to check, complete, ready", () => {
    assert.equal(threeDReady(blank).status, "MEDIA_NEEDED");
    assert.deepEqual(threeDReady(full).missing, []);
    assert.equal(threeDReady(full).status, "TO_CHECK");
    assert.equal(threeDReady({ ...full, checked: true }).status, "MEDIA_COMPLETE");
    assert.equal(threeDReady({ ...full, checked: true, modelVersion: 1 }).status, "READY");
    // A model alone never hides a gap.
    assert.equal(threeDReady({ ...full, checked: true, modelVersion: 1, packHeightMm: null }).status, "MEDIA_NEEDED");
});

test("sizes read from a photo still wait for a person", () => {
    assert.deepEqual(threeDReady({ ...full, sizeConfirmed: false }).missing, ["Size confirmed by staff"]);
});

test("same as opposite counts only while the opposite has a photo", () => {
    const noLeft = { ...full, have: full.have.filter((h) => h.view !== "box_left"), sides: { box_left: "same" as const } };
    assert.equal(threeDReady(noLeft).status, "TO_CHECK");
    const neither = { ...noLeft, have: noLeft.have.filter((h) => h.view !== "box_right"), sides: { box_left: "same" as const, box_right: "same" as const } };
    assert.deepEqual(threeDReady(neither).missing, ["Pack left", "Pack right"]);
});

test("a photo never stands in for the turning video", () => {
    assert.deepEqual(threeDReady({ ...full, have: full.have.map((h) => ({ ...h, type: "PHOTO" as const })) }).missing, ["Slow turning video"]);
});

test("a loose cable needs plugs and length, not six sides", () => {
    const cable = { ...blank, packType: "loose" as const, form: "cable" as const, have: photo("plug_a", "coil"), sides: { plug_b: "same" as const }, productLengthMm: 1500, sizeConfirmed: true };
    assert.equal(threeDReady(cable).status, "TO_CHECK");
});

test("answers a side does not allow are dropped", () => {
    assert.deepEqual(readSides({ front: "plain", box_left: "same", turn: "same", junk: "na", back: "x" }), { box_left: "same" });
    assert.deepEqual(readSides(null), {});
});

test("file checks", () => {
    assert.equal(threeDFileProblem("scale", "image/jpeg", 1000), null);
    assert.equal(threeDFileProblem("turn", "video/mp4", 1000), null);
    assert.ok(threeDFileProblem("turn", "image/jpeg", 1000));
    assert.ok(threeDFileProblem("scale", "image/heic", 1000));
    assert.ok(threeDFileProblem("turn", "video/mp4", 300 * 1024 * 1024));
});
