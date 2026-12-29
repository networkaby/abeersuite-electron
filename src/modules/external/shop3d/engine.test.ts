import assert from "node:assert/strict";
import { test } from "node:test";
import { SHOP_3D_FILES } from "@/shared/lib/constants/shop3d";
import { cleanShop3DUrl, namedShop3DUrl, pickShop3DUrl } from "./engine";

test("blank or odd addresses keep the 3D shop off", () => {
    for (const bad of [undefined, null, "", "  ", "3d", "/3d/0.1.0", "http://files.example.com/3d", "javascript:alert(1)", "data:text/javascript,1", "https://a:b@x.in/3d", "https://x.in/3d?x=1", "http://localhost.evil.in/3d"]) {
        assert.equal(cleanShop3DUrl(bad), null, String(bad));
    }
});

test("https folders and this PC's own build are accepted, without the last slash", () => {
    assert.equal(cleanShop3DUrl(" https://files.example.com/3d/0.1.0/ "), "https://files.example.com/3d/0.1.0");
    assert.equal(cleanShop3DUrl("http://localhost:3200/0.1.0"), "http://localhost:3200/0.1.0");
});

test("App Settings wins, then this PC's own build, then the version in code", () => {
    const saved = "https://files.example.com/3d/9.9.9", own = "http://localhost:3200/0.3.0";
    assert.equal(pickShop3DUrl(saved, own), saved);
    assert.equal(pickShop3DUrl(undefined, own), own);
    assert.equal(pickShop3DUrl("  ", undefined), SHOP_3D_FILES);
    assert.equal(pickShop3DUrl("not an address", undefined), SHOP_3D_FILES);
    assert.equal(cleanShop3DUrl(SHOP_3D_FILES), SHOP_3D_FILES);
    const named = "https://3d.networkservice.in/1.2.3";
    assert.equal(pickShop3DUrl(saved, own, named), saved);
    assert.equal(pickShop3DUrl(undefined, own, named), own);
    assert.equal(pickShop3DUrl(undefined, undefined, named), named);
    assert.equal(pickShop3DUrl(undefined, undefined, null), SHOP_3D_FILES);
});

test("shop.json names a version for this page, never an address", () => {
    const file = JSON.stringify({ versions: { 1: "0.9.9", 2: "1.0.0", 3: "https://evil.in/1.0.0", 4: "../x", 5: 7 } });
    assert.equal(namedShop3DUrl(file, 1), "https://3d.networkservice.in/0.9.9");
    assert.equal(namedShop3DUrl(file, 2), "https://3d.networkservice.in/1.0.0");
    for (const page of [3, 4, 5, 6]) assert.equal(namedShop3DUrl(file, page), null, String(page));
    for (const bad of ["", "null", "[]", "<html>", "{}"]) assert.equal(namedShop3DUrl(bad, 1), null, bad);
});
