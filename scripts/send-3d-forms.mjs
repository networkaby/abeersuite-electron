// Send the saved 3D forms (../abhayapuri-3d/product-forms/<SKU>.json) to a server: once to the local
// copy, later the very same files to live. Photos are named by link, so nothing is looked at twice.
//   node scripts/send-3d-forms.mjs local [SKU ...]
//   node scripts/send-3d-forms.mjs live  [SKU ...]     only after the release that has the 3D tables
// Safe to run again: a side already chosen on the product is kept, only its corners are refreshed.
import { readFileSync, readdirSync } from "node:fs";

const URLS = { local: "http://localhost:3000", live: "https://office.networkservice.in" };
const [where, ...only] = process.argv.slice(2);
const base = URLS[where];
if (!base) { console.error("Say where: local or live"); process.exit(1); }
for (const file of [".env.local", ".env"]) try { process.loadEnvFile(file); } catch { /* not there */ } // the first one wins
const key = process.env.PRODUCT_COPY_API_KEY;
if (!key) { console.error("PRODUCT_COPY_API_KEY is not in .env.local or .env"); process.exit(1); }

const headers = { "x-api-key": key, "content-type": "application/json" };
const ask = async (path, init) => {
    const res = await fetch(base + path, { ...init, headers, signal: AbortSignal.timeout(90_000) });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`${res.status} ${body.error ?? "no answer"}`);
    return body;
};

const dir = new URL("../../abhayapuri-3d/product-forms/", import.meta.url);
const forms = readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(new URL(f, dir), "utf8"))).filter((f) => !only.length || only.includes(f.sku));
let failed = 0;
for (const { sku, form } of forms) {
    try {
        const id = (await ask(`/api/agent/products?sku=${encodeURIComponent(sku)}`)).products[0]?.id;
        if (!id) throw new Error("no such product there");
        const r = await ask(`/api/agent/prep/${id}/3d`, { method: "POST", body: JSON.stringify(form) });
        console.log(`${sku}: saved · still missing: ${r.missing.join(", ") || "nothing"}${r.photosNotFound ? ` · ${r.photosNotFound.length} photos changed since, look again` : ""}`);
    } catch (e) { failed++; console.log(`${sku}: NOT saved - ${e.message}`); }
}
console.log(`${forms.length - failed} of ${forms.length} saved on ${where}`);
process.exitCode = failed ? 1 : 0;
