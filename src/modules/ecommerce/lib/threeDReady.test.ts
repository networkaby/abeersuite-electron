import assert from "node:assert/strict";
import { test } from "node:test";
import { flatFront, mediaPlace, mediaView, packFaces, readCorners, readSides, threeDFileProblem, threeDReady, type ThreeDInput } from "./threeDReady";
import { PHOTO_KIND_KEYS } from "./photoChecklist";

const blank: ThreeDInput = {
    packType: null, form: "solid", sides: {}, checked: false, modelVersion: null, have: [],
    packLengthMm: null, packWidthMm: null, packHeightMm: null, productLengthMm: null, productWidthMm: null, productHeightMm: null,
};
const photo = (...views: string[]) => views.map((view) => ({ view, type: "PHOTO" as const }));
const SIX = ["front", "back", "left", "right", "top", "bottom"];
const full: ThreeDInput = {
    ...blank, packType: "carton",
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

test("corners must be a clockwise four-sided shape inside the photo", () => {
    const good = [[0.1, 0.1], [0.9, 0.12], [0.88, 0.9], [0.12, 0.88]];
    assert.deepEqual(readCorners(good), good);
    assert.ok(readCorners([good[3], good[0], good[1], good[2]]), "a photo lying on its side");
    assert.equal(readCorners([...good].reverse()), null, "mirrored");
    assert.equal(readCorners([good[0], good[2], good[1], good[3]]), null, "crossed");
    assert.equal(readCorners([[0.1, 0.1], [1.2, 0.1], [0.9, 0.9], [0.1, 0.9]]), null, "outside");
    assert.equal(readCorners(null), null);
});

test("pack faces: needs a front, copies only a side said to be the same", () => {
    const corners = [[0, 0], [1, 0], [1, 1], [0, 1]];
    const at = (view: string) => ({ view, url: view, corners });
    assert.equal(packFaces([at("box_back")], null), null);
    assert.equal(packFaces([{ ...at("box_front"), corners: null }], null), null);
    const f = packFaces([at("box_front"), at("box_left"), at("front")], { box_right: "same", box_back: "plain" });
    assert.deepEqual(Object.keys(f!).sort(), ["front", "left", "right"]);
    assert.equal(f!.right!.url, "box_left");
});

test("a flat picture takes the pack's front, then the product, with or without corners", () => {
    const at = (view: string, corners: unknown = null) => ({ view, url: view, corners });
    assert.equal(flatFront([at("back"), at("box_back")]), null);
    assert.deepEqual(flatFront([at("back"), at("coil")]), { url: "coil", corners: null, packed: false });
    assert.deepEqual(flatFront([at("front"), at("box_front", "bad")]), { url: "box_front", corners: null, packed: true });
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
    const cable = { ...blank, packType: "loose" as const, form: "cable" as const, have: photo("plug_a", "coil"), sides: { plug_b: "same" as const }, productLengthMm: 1500 };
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
