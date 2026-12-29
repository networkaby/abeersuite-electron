import assert from "node:assert/strict";
import { createHash, createPrivateKey, createPublicKey, verify } from "node:crypto";
import { test } from "node:test";
import { isTownLoginReady, makeTownPass } from "./townPass";

const STATE = "0123456789abcdef", MOBILE = "9000000001";
const env = process.env as Record<string, string | undefined>;
const read = (pass: string) => JSON.parse(Buffer.from(pass.split(".")[0], "base64url").toString()) as Record<string, unknown>;

test("without a key nobody gets a pass, except while developing", () => {
    delete env.TOWN_LOGIN_KEY;
    env.NODE_ENV = "production";
    assert.equal(isTownLoginReady(), false);
    assert.equal(makeTownPass(MOBILE, STATE), null);
    env.NODE_ENV = "development";
    assert.equal(isTownLoginReady(), true);
});

test("the pass is signed, short, never the same, and does not hold the number", () => {
    env.NODE_ENV = "production";
    const seed = createHash("sha256").update("only for this test").digest();
    env.TOWN_LOGIN_KEY = seed.toString("base64url");
    const [a, b, other] = [makeTownPass(MOBILE, STATE)!, makeTownPass(MOBILE, STATE)!, makeTownPass("9000000002", STATE)!];
    const pub = createPublicKey(createPrivateKey({ key: Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), seed]), format: "der", type: "pkcs8" }));
    const [body, sig] = a.split(".");
    assert.ok(verify(null, Buffer.from(body), pub, Buffer.from(sig, "base64url")));
    assert.ok(!Buffer.from(body, "base64url").toString().includes(MOBILE));
    assert.equal(read(a).p, read(b).p);
    assert.notEqual(read(a).p, read(other).p);
    assert.notEqual(read(a).j, read(b).j);
    assert.equal(read(a).s, STATE);
    const left = Number(read(a).e) - Date.now();
    assert.ok(left > 0 && left <= 5 * 60_000);
});
