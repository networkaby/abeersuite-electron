import assert from "node:assert/strict";
import { test } from "node:test";
import { darkInAbhayapuri, doorPictures } from "./doorPicture";

const at = (time: string) => darkInAbhayapuri(Date.parse(`${time}:00+05:30`));

test("dark early in December, late in June, as in Assam", () => {
    assert.equal(at("2026-12-28T17:15"), true);
    assert.equal(at("2026-06-21T17:15"), false);
    assert.equal(at("2026-06-21T18:45"), true);
    assert.equal(at("2026-12-28T05:30"), true);
    assert.equal(at("2026-06-21T05:15"), false);
    assert.equal(at("2026-12-28T00:10"), true);
    assert.equal(at("2026-12-28T12:00"), false);
});

test("the pictures lie beside the 3D files", () => {
    assert.deepEqual(doorPictures("https://x/1.0.0", true), { wide: "https://x/1.0.0/door-wide-night.webp", tall: "https://x/1.0.0/door-tall-night.webp" });
});
