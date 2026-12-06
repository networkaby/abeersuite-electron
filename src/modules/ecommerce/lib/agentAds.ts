import "server-only";
import sharp from "sharp";
import { z } from "zod";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { incomingSettings } from "@/modules/incoming/lib/incomingApi";
import { shopAdsMode, type ShopAdsMode } from "@/modules/incoming/lib/incomingCatalog";
import { publishChangeServer } from "@/shared/lib/realtime/serverPublish";
import { businessTodayIso } from "@/shared/lib/format/formatDate";
import { uploadToCloudinary } from "@/shared/lib/cloudinary";
import { loadStorefrontProductsCached, pickDeals, storefrontCategories } from "@/shared/lib/shop/storefrontProducts";
import { productPath, type ShopProductPublic } from "@/shared/lib/shop/productPublic";
import { changeShopAds, readShopAdsSaved } from "@/shared/lib/shop/shopAdsStore";
import {
    AD_PRODUCT_RULES,
    AD_SIZES,
    adIncompleteReason,
    adSizeDef,
    isAdLive,
    newShopAd,
    type AdSize,
    type ShopAd,
} from "@/shared/lib/shop/ads";

/**
 * Claude's side of Campaigns → Shop Ads (/api/agent/ads…), on its own key
 * (Settings → Incoming API → Claude — Shop ads). Its ads carry `byClaude`; it may
 * change or delete only those. Mode Draft (default): every ad it makes or
 * changes is saved switched off, for staff to check and turn on. Mode Live: it
 * may switch its own ads on.
 *
 * Static artwork comes in only through ./{id}/image, which checks the picture
 * matches the ad's size — never as a bare imageUrl.
 */

export class AgentAdError extends Error {
    constructor(message: string, readonly status = 400) {
        super(message);
    }
}

export const agentAdsMode = async (): Promise<ShopAdsMode> => shopAdsMode(await incomingSettings("SHOP_ADS"));

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use yyyy-mm-dd");
// A shop path ("/cctv", "/shop?category=Mouse") or a full https link.
const href = z.string().trim().max(500).refine((v) => v.startsWith("/") || v.startsWith("https://"), "a shop path starting with / or an https:// link");

const fields = {
    name: z.string().trim().min(1).max(80),
    enabled: z.boolean(),
    priority: z.number().int().min(-100).max(100),
    startAt: isoDate.or(z.literal("")),
    endAt: isoDate.or(z.literal("")),
    sizes: z.array(z.enum(AD_SIZES as [AdSize, ...AdSize[]])).min(1),
    category: z.string().trim().max(80),
    imageAlt: z.string().trim().max(160),
    href,
    rule: z.enum(AD_PRODUCT_RULES.map((r) => r.value) as ["fixed", "bestDeal", "category", "underPrice"]),
    productId: z.number().int().positive(),
    sku: z.string().trim().min(1).max(40),
    ruleCategory: z.string().trim().max(80),
    maxPricePaise: z.number().int().positive(),
    eyebrow: z.string().trim().max(30),
    ctaLabel: z.string().trim().max(20),
};

export const newAgentAdSchema = z.object({ kind: z.enum(["static", "product"]), ...fields }).partial({
    enabled: true, priority: true, startAt: true, endAt: true, sizes: true, category: true, imageAlt: true, href: true,
    rule: true, productId: true, sku: true, ruleCategory: true, maxPricePaise: true, eyebrow: true, ctaLabel: true,
}).strict();
export const patchAgentAdSchema = z.object(fields).partial().strict();
type AdInput = z.infer<typeof patchAgentAdSchema>;

/** The error names the field, so the agent can fix it. */
export function zodMessage(e: z.ZodError): string {
    const i = e.issues[0];
    return i ? `${i.path.join(".") || "body"}: ${i.message}` : "Invalid ad";
}

/** An ad as the agent sees it: the record, whether it is its own, and where it stands today. */
export function agentAdView(ad: ShopAd, todayIso = businessTodayIso()) {
    const missing = adIncompleteReason(ad);
    const status = missing ? `incomplete: ${missing}` : !ad.enabled ? "off" : isAdLive(ad, todayIso) ? "live" : "scheduled";
    return { ...ad, mine: ad.byClaude === true, status };
}

// ── The catalogue the agent picks from ────────────────────────────────────────

async function skusFor(ids: number[]): Promise<Map<number, string>> {
    if (ids.length === 0) return new Map();
    const rows = await prisma.invProduct.findMany({ where: { id: { in: ids } }, select: { id: true, sku: true } });
    return new Map(rows.map((r) => [r.id, r.sku]));
}

async function productRows(list: ShopProductPublic[]) {
    const skus = await skusFor(list.map((p) => p.id));
    return list.map((p) => ({
        id: p.id,
        sku: skus.get(p.id) ?? null,
        name: p.displayName,
        category: p.category,
        brand: p.brand,
        pricePaise: p.pricePaise,
        mrpPaise: p.mrpPaise,
        offPct: p.mrpPaise && p.mrpPaise > p.pricePaise ? Math.round(((p.mrpPaise - p.pricePaise) / p.mrpPaise) * 100) : 0,
        orderable: p.orderable,
        link: productPath(p),
    }));
}

/** Categories on the shop, and products: the best deals, or up to 30 matches for `q` (name, brand, category or SKU). */
export async function agentAdCatalogue(q: string | null) {
    const products = await loadStorefrontProductsCached();
    let picked: ShopProductPublic[];
    if (q) {
        const words = q.toLowerCase().split(/\s+/).filter(Boolean);
        const bySku = await prisma.invProduct.findMany({ where: { sku: { equals: q.trim(), mode: "insensitive" } }, select: { id: true } });
        const skuIds = new Set(bySku.map((r) => r.id));
        picked = products
            .filter((p) => skuIds.has(p.id) || words.every((w) => `${p.displayName} ${p.name} ${p.brand ?? ""} ${p.category}`.toLowerCase().includes(w)))
            .slice(0, 30);
    } else {
        picked = pickDeals(products, 15);
    }
    return {
        categories: storefrontCategories(products).map((c) => ({ name: c.name, products: c.count })),
        products: await productRows(picked),
    };
}

// ── Building an ad from the agent's input ─────────────────────────────────────

async function resolveInput(input: AdInput): Promise<Omit<AdInput, "sku">> {
    const { sku, ...rest } = input;
    const products = await loadStorefrontProductsCached();
    if (sku) {
        const row = await prisma.invProduct.findFirst({ where: { sku: { equals: sku, mode: "insensitive" } }, select: { id: true } });
        if (!row) throw new AgentAdError(`sku: no product with SKU ${sku}`);
        rest.productId = row.id;
        rest.rule ??= "fixed";
    }
    if (rest.productId && !products.some((p) => p.id === rest.productId)) {
        throw new AgentAdError(`productId: product ${rest.productId} is not on the shop (not published), so it cannot be advertised`);
    }
    const names = new Set(products.map((p) => p.category));
    for (const key of ["category", "ruleCategory"] as const) {
        const v = rest[key];
        if (v && !names.has(v)) throw new AgentAdError(`${key}: "${v}" is not a shop category — use a name from GET /api/agent/ads`);
    }
    return rest;
}

/** Fields that belong to the other kind are dropped, so a static ad never carries a rule and the other way round. */
function merge(base: ShopAd, input: Omit<AdInput, "sku">, mode: ShopAdsMode, enabledBefore: boolean): ShopAd {
    const ad: ShopAd = { ...base };
    for (const [k, v] of Object.entries(input)) {
        if (k === "enabled") continue;
        (ad as unknown as Record<string, unknown>)[k] = v === "" ? undefined : v;
    }
    if (ad.kind === "static") {
        delete ad.rule; delete ad.productId; delete ad.ruleCategory; delete ad.maxPricePaise;
        if (ad.sizes.length !== 1) throw new AgentAdError("sizes: a static ad is artwork made for ONE size — send exactly one");
    } else {
        delete ad.imageUrl; delete ad.imageAlt; delete ad.href;
    }
    ad.byClaude = true;
    delete ad.sample;
    // Draft: any change waits for staff again. Live: the agent's own on / off, else as it was.
    ad.enabled = mode === "LIVE" ? (input.enabled ?? enabledBefore) : false;
    return ad;
}

function draftNote(mode: ShopAdsMode, ad: ShopAd): string {
    const missing = adIncompleteReason(ad);
    const parts = [
        mode === "DRAFT" ? "Draft mode: saved switched off — staff check it on Campaigns → Shop Ads and turn it on." : ad.enabled ? "Live mode: switched on." : "Live mode: saved switched off (send enabled: true to switch it on).",
    ];
    if (missing) parts.push(`Not ready yet: ${missing}${ad.kind === "static" && !ad.imageUrl ? " — upload the artwork through POST /api/agent/ads/{id}/image" : ""}.`);
    return parts.join(" ");
}

async function saved<T>(work: Promise<T>): Promise<T> {
    const out = await work;
    void publishChangeServer(["catalogue"]);
    return out;
}

function ownAd(ads: ShopAd[], id: string): { ad: ShopAd; i: number } {
    const i = ads.findIndex((a) => a.id === id);
    if (i < 0) throw new AgentAdError("No ad with that id", 404);
    if (!ads[i].byClaude) throw new AgentAdError("That ad was made by staff — you may change or delete only your own ads", 403);
    return { ad: ads[i], i };
}

export async function createAgentAd(body: z.infer<typeof newAgentAdSchema>) {
    const mode = await agentAdsMode();
    const { kind, ...rest } = body;
    const input = await resolveInput(rest);
    const base = newShopAd(kind);
    if (kind === "static" && !input.sizes) throw new AgentAdError("sizes: a static ad needs its ONE size, e.g. [\"billboard\"]");
    const ad = merge(base, input, mode, false);
    const { result } = await saved(changeShopAds((ads) => ({ ads: [...ads, ad], result: ad })));
    return { mode, note: draftNote(mode, result), ad: agentAdView(result) };
}

export async function updateAgentAd(id: string, body: AdInput) {
    const mode = await agentAdsMode();
    const input = await resolveInput(body);
    const { result } = await saved(
        changeShopAds((ads) => {
            const { ad, i } = ownAd(ads, id);
            const next = merge(ad, input, mode, ad.enabled);
            ads[i] = next;
            return { ads, result: next };
        }),
    );
    return { mode, note: draftNote(mode, result), ad: agentAdView(result) };
}

export async function deleteAgentAd(id: string) {
    await saved(
        changeShopAds((ads) => {
            ownAd(ads, id);
            return { ads: ads.filter((a) => a.id !== id), result: null };
        }),
    );
    return { deleted: id };
}

// ── Artwork ───────────────────────────────────────────────────────────────────

export const AD_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
/** How far the picture's shape may stray from the size's (2 %), and how much bigger than the size it may be (2× for sharp screens). */
const RATIO_SLACK = 0.02;
const MAX_SCALE = 2;

/** Read a picture from an https link, once, with the same limits as an upload. */
export async function fetchAdImage(url: string): Promise<Buffer> {
    let res: Response;
    try {
        res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    } catch {
        throw new AgentAdError("url: could not fetch the picture");
    }
    if (!res.ok) throw new AgentAdError(`url: the picture's host answered ${res.status}`);
    const bytes = Buffer.from(await res.arrayBuffer());
    if (bytes.byteLength > AD_IMAGE_MAX_BYTES) throw new AgentAdError("url: the picture is over 5 MB");
    return bytes;
}

/** Check the picture is a JPG / PNG / WebP of the ad size's shape, at least its pixels and at most twice them. */
async function checkArtwork(bytes: Buffer, size: AdSize): Promise<{ w: number; h: number; type: string }> {
    let meta: Awaited<ReturnType<ReturnType<typeof sharp>["metadata"]>>;
    try {
        meta = await sharp(bytes).metadata();
    } catch {
        throw new AgentAdError("file: not a picture we can read");
    }
    const type = meta.format === "jpeg" ? "image/jpeg" : meta.format === "png" ? "image/png" : meta.format === "webp" ? "image/webp" : null;
    if (!type) throw new AgentAdError(`file: send a JPG, PNG or WebP (this is ${meta.format ?? "unknown"})`);
    const w = meta.width ?? 0;
    const h = meta.height ?? 0;
    const [pw, ph] = adSizeDef(size).px;
    const def = adSizeDef(size);
    const want = `${def.label} is ${pw}×${ph} (up to ${pw * MAX_SCALE}×${ph * MAX_SCALE} at the same shape)`;
    if (!w || !h) throw new AgentAdError("file: the picture has no size");
    if (Math.abs(w / h - pw / ph) / (pw / ph) > RATIO_SLACK) throw new AgentAdError(`file: the picture is ${w}×${h}, the wrong shape — ${want}`);
    if (w < pw) throw new AgentAdError(`file: the picture is ${w}×${h}, too small — ${want}`);
    if (w > pw * MAX_SCALE) throw new AgentAdError(`file: the picture is ${w}×${h}, too big — ${want}`);
    return { w, h, type };
}

export async function setAgentAdImage(id: string, bytes: Buffer, alt: string | undefined) {
    const mode = await agentAdsMode();
    const { ads } = await readShopAdsSaved();
    const { ad } = ownAd(ads, id);
    if (ad.kind !== "static") throw new AgentAdError("A product ad draws its photo from the product — only a static ad takes artwork");
    const size = ad.sizes[0];
    const { w, h, type } = await checkArtwork(bytes, size);
    const url = await uploadToCloudinary(new Blob([new Uint8Array(bytes)], { type }), "shop/ads");
    if (!url) throw new AgentAdError("Could not store the picture — Cloudinary is not set up or refused it", 502);
    const { result } = await saved(
        changeShopAds((list) => {
            const { ad: now, i } = ownAd(list, id);
            if (now.kind !== "static" || now.sizes[0] !== size) throw new AgentAdError("The ad changed while the picture was uploading — send it again", 409);
            const next: ShopAd = { ...now, imageUrl: url, ...(alt ? { imageAlt: alt } : {}), enabled: mode === "LIVE" ? now.enabled : false };
            list[i] = next;
            return { ads: list, result: next };
        }),
    );
    return { mode, note: draftNote(mode, result), picture: `${w}×${h}`, ad: agentAdView(result) };
}
