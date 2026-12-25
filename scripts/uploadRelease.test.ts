import assert from "node:assert/strict";
import { test } from "node:test";
import { uploadRelease } from "./uploadRelease";

/** A pretend GitHub repo; `fail(step, call)` = "before" / "after" drops the connection around that call. */
function run(o: { state?: "none" | "draft" | "live"; skipPublished?: boolean; fail?: (step: string, call: number) => "before" | "after" | undefined }) {
    let state = o.state ?? "none";
    const steps: string[] = [], waits: number[] = [];
    const gh = (...args: string[]) => {
        const step = args[1];
        steps.push(step);
        const drop = o.fail?.(step, steps.filter((s) => s === step).length);
        if (drop === "before") throw new Error("connect ETIMEDOUT");
        if (step === "create") state = "draft";
        if (step === "upload") assert.equal(state, "draft", "files go to a draft only");
        if (step === "edit") state = "live";
        if (drop === "after") throw new Error("connect ETIMEDOUT");
        return step === "list" ? JSON.stringify(state === "none" ? [] : [{ tagName: "v9.9.9", isDraft: state === "draft" }]) : "";
    };
    const go = () => uploadRelease({
        gh, tagName: "v9.9.9", title: "9.9.9", notesFile: "n.md", files: ["a.exe"], prerelease: false,
        skipPublished: o.skipPublished ?? false, wait: (ms) => void waits.push(ms), log: () => {},
    });
    return { go, steps, waits, state: () => state };
}

test("a clean upload publishes only after the files are up", () => {
    const r = run({});
    assert.equal(r.go(), "published");
    assert.deepEqual(r.steps, ["list", "create", "upload", "edit"]);
});

test("a dropped upload is tried again on the same draft", () => {
    const r = run({ fail: (s, n) => (s === "upload" && n <= 2 ? "before" : undefined) });
    assert.equal(r.go(), "published");
    assert.equal(r.steps.filter((s) => s === "create").length, 1);
    assert.deepEqual(r.waits, [5_000, 15_000]);
});

test("a lost answer never makes a second draft or a false failure", () => {
    for (const step of ["create", "edit"]) {
        const r = run({ fail: (s, n) => (s === step && n === 1 ? "after" : undefined) });
        assert.equal(r.go(), "published", step);
        assert.equal(r.steps.filter((s) => s === "create").length, 1, step);
        assert.equal(r.state(), "live", step);
    }
});

test("it gives up after four tries and leaves a draft, never half a release", () => {
    const r = run({ fail: (s) => (s === "upload" ? "before" : undefined) });
    assert.throws(r.go, /ETIMEDOUT/);
    assert.equal(r.steps.filter((s) => s === "upload").length, 4);
    assert.equal(r.state(), "draft");
});

test("a published release is refused by a first run and left alone by a retry", () => {
    const first = run({ state: "live" });
    assert.throws(first.go, /already published/);
    assert.deepEqual(first.waits, []);
    const again = run({ state: "live", skipPublished: true });
    assert.equal(again.go(), "already");
    assert.deepEqual(again.steps, ["list"]);
});
