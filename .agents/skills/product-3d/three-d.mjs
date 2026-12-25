// Photo helper for the product-3d skill. Reads products, never writes to a server:
// saving is scripts/send-3d-forms.mjs. Run from the abeersuite-electron folder.
//
//   node three-d.mjs list [--collection "Gaming"] [--all-stock] [--stage published]
//   node three-d.mjs photos <SKU...>      download; one contact sheet per product: sheet-<SKU>.jpg
//   node three-d.mjs look <SKU> <n> [x,y,w,h]   photo n large with a 0-100 ruler; a box (percent) zooms in
//   node three-d.mjs check <SKU...>       draft-<SKU>.json -> flat-<SKU>.jpg, every pack side straightened
//   node three-d.mjs keep <SKU...>        a checked draft -> ../abhayapuri-3d/product-forms/<SKU>.json
//
// Needs $WORK (a temp folder), $PRODUCT_COPY_READ_URL and $PRODUCT_COPY_API_KEY.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const APP = process.cwd();
if (!fs.existsSync(path.join(APP, "../abhayapuri-3d/product-forms"))) stop("Run this from the abeersuite-electron folder, with the abhayapuri-3d repo beside it.");
const sharp = createRequire(path.join(APP, "package.json"))("sharp");
const { WORK, PRODUCT_COPY_READ_URL: BASE, PRODUCT_COPY_API_KEY: KEY } = process.env;
if (!WORK) stop("Set WORK to a temp folder.");
fs.mkdirSync(WORK, { recursive: true });

const BOX = ["carton", "card", "pouch", "loose"], FORM = ["solid", "cable"], WHY = ["same", "plain", "na"];
const PACK = ["front", "back", "left", "right", "top", "bottom"];
const VIEWS = [...PACK.map((s) => `box_${s}`), "box_scale", ...PACK, "plug_a", "plug_b", "coil", "scale"];
const at = (f) => path.join(WORK, f);
const read = (f) => JSON.parse(fs.readFileSync(at(f), "utf8"));
const [mode, ...rest] = process.argv.slice(2);

function stop(why) { console.error(why); process.exit(1); }
async function api(route) {
    if (!BASE || !KEY) stop("Set PRODUCT_COPY_READ_URL and PRODUCT_COPY_API_KEY.");
    const res = await fetch(BASE + route, { headers: { "x-api-key": KEY }, signal: AbortSignal.timeout(90_000) });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`${res.status} ${body.error ?? "no answer"}`);
    return body;
}
/** Work through a list a few at a time. */
async function each(list, n, fn) { const q = [...list]; await Promise.all(Array.from({ length: n }, async () => { for (let x; (x = q.shift()) !== undefined;) await fn(x); })); }
const label = (text, x, y, size = 20) => ({ input: Buffer.from(`<svg width="${text.length * size * 0.62 + 10}" height="${size + 10}"><rect width="100%" height="100%" fill="#ff0"/><text x="5" y="${size + 1}" font-family="Arial" font-size="${size}">${text}</text></svg>`), left: x, top: y });

async function list() {
    const opt = (k, d) => { const i = rest.indexOf(`--${k}`); return i < 0 ? d : rest[i + 1]; };
    const q = new URLSearchParams({ need: "3d", stage: opt("stage", "published"), limit: "50" });
    if (opt("collection")) q.set("collection", opt("collection"));
    if (!rest.includes("--all-stock")) q.set("inStock", "1");
    const products = [];
    for (let before = ""; before !== null;) {
        if (before) q.set("before", before);
        const page = await api(`/api/agent/products?${q}`);
        products.push(...page.products); before = page.nextBefore;
    }
    for (const p of products) console.log(`${p.sku} | ${p.name} | ${p.photos} photos | stock ${p.stock}`);
    console.log(`${products.length} to fill`);
}

async function photos() {
    await each(rest, 3, async (sku) => {
        try {
            const p = (await api(`/api/agent/products?sku=${encodeURIComponent(sku)}`)).products[0];
            if (!p) throw new Error("no such product");
            const { threeD } = await api(`/api/agent/prep/${p.id}`);
            const list = threeD.media.filter((m) => m.inShop && m.type === "PHOTO");
            if (!list.length) throw new Error("no photos");
            const C = 480, comp = [], saved = [];
            await each(list.entries(), 4, async ([i, m]) => {
                const n = i + 1, file = `ph-${sku}-${n}.png`;
                const get = () => fetch(m.src.includes("/upload/") ? m.src.replace("/upload/", "/upload/c_limit,w_1400,h_1400,q_85/") : m.src, { signal: AbortSignal.timeout(60_000) });
                const res = await get().catch(get); // one more try: a dropped connection is common here
                if (!res.ok) throw new Error(`photo ${n}: ${res.status}`);
                // rotate(): turn it the way browsers show it, or the corners would belong to another picture.
                const { width, height } = await sharp(Buffer.from(await res.arrayBuffer())).rotate().flatten({ background: "#fff" }).png().toFile(at(file));
                saved[i] = { n, url: m.src, file, w: width, h: height, view: m.view, corners: !!m.corners };
                const x = (i % 4) * C, y = Math.floor(i / 4) * C;
                comp.push({ input: await sharp(at(file)).resize(C - 6, C - 6, { fit: "contain", background: "#fff" }).toBuffer(), left: x, top: y }, label(`${n}  ${width}x${height}${m.view ? "  " + m.view : ""}`, x, y));
            });
            await sharp({ create: { width: C * Math.min(4, list.length), height: C * Math.ceil(list.length / 4), channels: 3, background: "#888" } }).composite(comp).jpeg({ quality: 85 }).toFile(at(`sheet-${sku}.jpg`));
            fs.writeFileSync(at(`photos-${sku}.json`), JSON.stringify({ sku, name: p.name, photos: saved }, null, 1));
            console.log(`${sku} | ${p.name} | ${list.length} photos | ${at(`sheet-${sku}.jpg`)}`);
        } catch (e) { process.exitCode = 1; console.log(`${sku}: FAILED - ${e.message}`); }
    });
}

async function look() {
    const [sku, n, box] = rest, p = read(`photos-${sku}.json`).photos[n - 1];
    if (!p) stop(`${sku} has no photo ${n}`);
    const { width: W, height: H } = await sharp(at(p.file)).metadata(), [x, y, w, h] = box ? box.split(",").map(Number) : [0, 0, 100, 100];
    if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0 || x < 0 || y < 0 || x + w > 100 || y + h > 100) stop("box: x,y,w,h in percent, inside the photo");
    const cut = { left: Math.round(x / 100 * W), top: Math.round(y / 100 * H), width: Math.max(1, Math.floor(w / 100 * W)), height: Math.max(1, Math.floor(h / 100 * H)) };
    const k = 1300 / Math.max(cut.width, cut.height), ow = Math.round(cut.width * k), oh = Math.round(cut.height * k), M = 44, step = Math.max(w, h) > 50 ? 5 : Math.max(w, h) > 20 ? 2 : 1;
    let g = "";
    const line = (v, across) => { const s = across ? (v - x) / w * ow + M : (v - y) / h * oh + M, big = v % (step * 2) === 0;
        g += across ? `<line x1="${s}" y1="${M}" x2="${s}" y2="${oh + M}"/>${big ? `<text x="${s - 9}" y="30">${v}</text>` : ""}` : `<line x1="${M}" y1="${s}" x2="${ow + M}" y2="${s}"/>${big ? `<text x="6" y="${s + 6}">${v}</text>` : ""}`; };
    for (let v = Math.ceil(x / step) * step; v <= x + w; v += step) line(v, true);
    for (let v = Math.ceil(y / step) * step; v <= y + h; v += step) line(v, false);
    const svg = `<svg width="${ow + M}" height="${oh + M}"><g stroke="#f0f" stroke-opacity=".55" stroke-width="1" fill="#000" font-family="Arial" font-size="18"><g>${g.replaceAll("<text", '<text stroke="none"')}</g></g></svg>`;
    const inner = await sharp(at(p.file)).extract(cut).resize(ow, oh).toBuffer(), out = at(`look-${sku}-${n}.jpg`);
    await sharp({ create: { width: ow + M, height: oh + M, channels: 3, background: "#fff" } }).composite([{ input: inner, left: M, top: M }, { input: Buffer.from(svg), left: 0, top: 0 }]).jpeg({ quality: 88 }).toFile(out);
    console.log(out);
}

/** Points read off the contact sheet (480 px cells, photo centred in 474) -> percent of photo n. */
function offSheet(pts, n, { w, h }) {
    const k = 474 / Math.max(w, h), x0 = ((n - 1) % 4) * 480 + (474 - w * k) / 2, y0 = Math.floor((n - 1) / 4) * 480 + (474 - h * k) / 2;
    // A point a little outside is the photo's own edge; far outside belongs to another photo.
    const pct = (v) => (v > -2 && v < 102 ? Math.min(100, Math.max(0, v)) : NaN);
    return pts.map(([x, y]) => [pct((x - x0) / (w * k) * 100), pct((y - y0) / (h * k) * 100)]);
}
/** A draft names photos by number, corners in percent (or `sheet`: contact sheet points); every mistake is told at once. */
function readDraft(sku) {
    const d = read(`draft-${sku}.json`), { photos } = read(`photos-${sku}.json`), bad = [], seen = new Map(), retag = {}, corners = {};
    if (!BOX.includes(d.box)) bad.push(`box: one of ${BOX.join(", ")}`);
    if (!FORM.includes(d.form)) bad.push(`form: one of ${FORM.join(", ")}`);
    for (const [n, v] of Object.entries(d.photos ?? {})) {
        const p = photos[n - 1], { side, corners: typed, sheet } = typeof v === "string" ? { side: v } : v;
        if (!p) { bad.push(`photo ${n}: not there`); continue; }
        const c = typed ?? (Array.isArray(sheet) && sheet.every(Array.isArray) ? offSheet(sheet, +n, p) : sheet);
        if (!VIEWS.includes(side)) { bad.push(`photo ${n}: "${side}" is not a side`); continue; }
        if (seen.has(side)) bad.push(`photos ${seen.get(side)} and ${n} are both ${side}: keep the better one`);
        seen.set(side, n); retag[p.url] = side;
        const needs = d.box === "carton" && PACK.some((s) => side === `box_${s}`);
        if (needs && !c) bad.push(`photo ${n}: ${side} needs its 4 corners`);
        if (c && (!Array.isArray(c) || c.length !== 4 || !c.every((q) => Array.isArray(q) && q.length === 2 && q.every((z) => z >= 0 && z <= 100)))) { bad.push(`photo ${n}: corners are 4 points [x, y], inside that photo`); continue; }
        if (!c) continue;
        const turns = c.every(([ax, ay], i) => { const [bx, by] = c[(i + 1) % 4], [ex, ey] = c[(i + 2) % 4]; return (bx - ax) * (ey - by) - (by - ay) * (ex - bx) > 5; });
        if (!turns) bad.push(`photo ${n}: corners must go clockwise`);
        corners[p.url] = c.map((q) => q.map((z) => +(z / 100).toFixed(4)));
    }
    for (const [s, w] of Object.entries(d.sides ?? {})) {
        if (!VIEWS.includes(s) || !WHY.includes(w)) bad.push(`sides: ${s} = ${w} is not allowed`);
        if (seen.has(s)) bad.push(`sides: ${s} has a photo, so it needs no reason`);
    }
    for (const k of ["packMm", "productMm"]) if (d[k] && !["length", "width", "height"].every((s) => d[k][s] == null || (Number.isInteger(d[k][s]) && d[k][s] > 0))) bad.push(`${k}: whole millimetres`);
    return { photos, bad, form: { box: d.box, form: d.form, sides: d.sides ?? {}, retag, corners, ...(d.packMm && { packMm: d.packMm }), ...(d.productMm && { productMm: d.productMm }) } };
}

async function check() {
    // The very code the 3D shop straightens with, so what is seen here is what customers get.
    const warp = path.join(APP, "../abhayapuri-3d/src/warp.ts");
    if (!fs.existsSync(warp)) stop(`Not found: ${warp}`);
    const { unwarp } = await import(pathToFileURL(warp));
    for (const sku of rest) {
        const { photos, bad, form } = readDraft(sku);
        fs.rmSync(at(`ok-${sku}`), { force: true });
        if (bad.length) { process.exitCode = 1; console.log(`${sku}: FIX\n  ${bad.join("\n  ")}`); continue; }
        const C = 420, comp = [], shapes = {};
        for (const [i, p] of photos.filter((q) => form.corners[q.url]).entries()) {
            const { data, info } = await sharp(at(p.file)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
            const o = unwarp({ data: new Uint8ClampedArray(data), width: info.width, height: info.height }, form.corners[p.url], 900), side = form.retag[p.url].replace("box_", "");
            shapes[side] = o.aspect;
            const x = (i % 3) * C, y = Math.floor(i / 3) * C;
            comp.push({ input: await sharp(Buffer.from(o.data), { raw: { width: o.width, height: o.height, channels: 4 } }).resize(C - 8, C - 8, { fit: "contain", background: "#0c0" }).png().toBuffer(), left: x, top: y }, label(`${p.n} ${side}`, x, y));
        }
        // Opposite sides of one box have the same shape: a big difference means a wrong corner or a wrong side.
        const odd = [["front", "back"], ["left", "right"], ["top", "bottom"]].filter(([a, b]) => shapes[a] && shapes[b] && Math.abs(Math.log(shapes[a] / shapes[b])) > 0.12).map(([a, b]) => `${a} ${shapes[a].toFixed(2)} and ${b} ${shapes[b].toFixed(2)}`);
        if (comp.length) await sharp({ create: { width: C * Math.min(3, comp.length / 2), height: C * Math.ceil(comp.length / 6), channels: 3, background: "#888" } }).composite(comp).jpeg({ quality: 88 }).toFile(at(`flat-${sku}.jpg`));
        fs.writeFileSync(at(`ok-${sku}`), fs.readFileSync(at(`draft-${sku}.json`)));
        const round = ["front", "back", "left", "right"].every((s) => shapes[s] || (form.sides[`box_${s}`] === "same" && shapes[{ front: "back", back: "front", left: "right", right: "left" }[s]]));
        console.log(`${sku}: ${form.box}, ${form.box !== "carton" ? "flat photo" : round ? "3D box" : "flat photo (not all 4 sides)"}${comp.length ? ` | look at ${at(`flat-${sku}.jpg`)}` : ""}${odd.length ? `\n  LOOK AGAIN, shapes differ: ${odd.join("; ")}` : ""}`);
    }
}

function keep() {
    for (const sku of rest) {
        const same = fs.existsSync(at(`ok-${sku}`)) && fs.readFileSync(at(`ok-${sku}`), "utf8") === fs.readFileSync(at(`draft-${sku}.json`), "utf8");
        if (!same) { process.exitCode = 1; console.log(`${sku}: NOT kept - run check on this draft first`); continue; }
        fs.writeFileSync(path.join(APP, `../abhayapuri-3d/product-forms/${sku}.json`), `${JSON.stringify({ sku, form: readDraft(sku).form }, null, 1)}\n`);
        console.log(`${sku}: kept`);
    }
}

const run = { list, photos, look, check, keep }[mode];
if (!run) stop("Say what to do: list, photos, look, check or keep");
if (mode !== "list" && !rest.length) stop("Name at least one SKU.");
await run();
