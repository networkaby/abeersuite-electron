import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { PUBLIC_API_ALLOWLIST } from "./appModeCore";

const ROOT = join(__dirname, "../../..");

/** The shop's build deletes every other folder under `src/app/api`: a page that calls one works here and gets 404 online. */
test("every API the customer pages call is kept in the shop's build", () => {
    const missing: string[] = [];
    for (const dir of ["src/modules/external", "src/app/(external)", "src/app/m-shop-app"]) {
        for (const f of readdirSync(join(ROOT, dir), { recursive: true, encoding: "utf8" })) {
            if (!/\.tsx?$/.test(f) || /\.test\.tsx?$/.test(f)) continue;
            for (const [, api] of readFileSync(join(ROOT, dir, f), "utf8").matchAll(/["'`]\/api\/([\w-]+)/g)) if (!PUBLIC_API_ALLOWLIST.has(api)) missing.push(`${dir}/${f}: /api/${api}`);
        }
    }
    assert.deepEqual(missing, []);
});
