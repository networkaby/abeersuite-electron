import "server-only";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { COMPANY_DETAILS } from "@/shared/lib/constants/companyDetails";
import { BUSINESS_TIME_ZONE } from "@/shared/lib/constants/business";
import { isR2Configured, messagesBucket, presignR2, putR2 } from "@/shared/lib/storage/r2";
import { productPath, type ShopProductPublic } from "@/shared/lib/shop/productPublic";
import { loadStorefrontProducts } from "@/shared/lib/shop/storefrontProducts";
import { chargeableUnitGrams, DEFAULT_ITEM_WEIGHT_GRAMS } from "@/modules/delivery/lib/chargeableWeight";
import { loadDeliveryMethod, type ShiprocketConfig } from "@/modules/delivery/lib/deliveryMethods";
import { bundleChargeableGrams, loadBundleShopMap } from "@/modules/inventory/lib/bundlesServer";
import { googleStoreCode } from "@/modules/campaigns/lib/googleBusiness";
import { makerGtin } from "@/shared/lib/inventory/productCodes";
import { appSetting } from "@/shared/lib/settings/appSettings.server";

/**
 * Product feeds — the shop's catalogue for Google Merchant Center (RSS/XML) and
 * the Meta catalog (CSV), at /feeds/google.xml and /feeds/meta.csv on the shop
 * host. Owner, 2026-10-23: "max one rebuild in a day only if dirty".
 *
 * Google and Meta each fetch once a day (their schedule, set by us). The first
 * fetch of a business day asks Postgres for one md5 of the feed's inputs (~32
 * bytes of egress): unchanged → the stored files stand; changed → both files are
 * rebuilt from the shop's own list (loadStorefrontProducts — the same products,
 * prices and stock status the shop shows) and stored. Every other fetch that day
 * only reads the small state file. Files live in private R2 and the route
 * redirects to a short signed link, so serving them costs no Vercel bandwidth.
 * The cost, which changes on every sale, is not an input; the
 * sale price and "in stock" are, so a sale that moves either rebuilds once.
 *
 * /feeds/google-local.xml is the same products' in-store stock for Merchant
 * Center's Free local listings (Business Profile and Maps "in store"): store
 * code + id + in stock or not, built in the same rebuild. Google takes it only
 * as a separate local-inventory source — the online feed has no place for a
 * store. The store code is read from the connected Business Profile listing;
 * without one the local file is not written and the day's check tries again.
 */

// The bucket is shared with live: a dev server writes its own folder, so a feed
// built from the local copy can never stand in for the live one for a day.
const PREFIX = process.env.NODE_ENV === "production" ? "feeds/" : "feeds-dev/";

export const FEED_FILES = {
    google: { key: `${PREFIX}google.xml`, type: "application/xml; charset=utf-8" },
    meta: { key: `${PREFIX}meta.csv`, type: "text/csv; charset=utf-8" },
    googleLocal: { key: `${PREFIX}google-local.xml`, type: "application/xml; charset=utf-8" },
} as const;
export type FeedKind = keyof typeof FEED_FILES;

const STATE_KEY = `${PREFIX}state.json`;
/** Bump when a rebuild starts writing a new file or a new field, so a stored state from before is rebuilt once. */
const FEED_VERSION = 4;
/** How long the signed link Google / Meta are redirected to stays valid. */
const LINK_SECONDS = 3600;

export type FeedState = {
    /** Business day (YYYY-MM-DD, shop time zone) the inputs were last checked. */
    day: string;
    /** md5 of the inputs the files were built from. */
    hash: string;
    builtAt: string;
    checkedAt: string;
    count: number;
    /** FEED_VERSION the files were built at; missing = before google-local.xml. */
    version?: number;
    /** Business Profile store code the local file was built with; null = no local file this time. */
    storeCode?: string | null;
    /** Why there is no local file (no store code, Google not connected …), for the office page. */
    localProblem?: string | null;
};

const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: BUSINESS_TIME_ZONE }).format(new Date());

/**
 * One md5 over every column that can change what the feed says, for products
 * the shop lists — computed in the database, so only the hash crosses the wire.
 * Deliberately left out: cost, valuation and anything else a sale rewrites that
 * the customer never sees; stock enters only as "has some / tracked or not".
 */
async function inputsHash(): Promise<string> {
    const rows = await prisma.$queryRaw<{ h: string }[]>`
        SELECT md5(coalesce(string_agg(concat_ws('~',
            p.id, p."isActive", p.name, p."shopSubheading", p."shopDescription", p.slug,
            p."imageUrl", p."galleryJson"::text, p."effectiveSalePricePaise", p."mrpPaise",
            p."shopCategory", p."shopBadge", p."groupId", p."categoryId", b.name, p."modelNo",
            p."allowBackorder", p.stock IS NULL, p.stock - p.reserved > 0,
            coalesce(p."weightGrams"::text, ''), coalesce(p."lengthCm"::text, ''),
            coalesce(p."breadthCm"::text, ''), coalesce(p."heightCm"::text, ''),
            coalesce((SELECT string_agg(c.value, ',' ORDER BY c."sortOrder", c.id) FROM inv_product_codes c
                WHERE c."productId" = p.id AND c.kind IN ('EAN', 'UPC')), '')
        ), '|' ORDER BY p.id), '')) AS h
        FROM "InvProduct" p LEFT JOIN "InvBrand" b ON b.id = p."brandId"
        WHERE p."isListedInShop" = true`;
    return rows[0]?.h ?? "";
}

async function readState(): Promise<FeedState | null> {
    try {
        const res = await fetch(presignR2({ bucket: messagesBucket(), key: STATE_KEY, method: "GET", expiresSec: 60 }), { cache: "no-store" });
        return res.ok ? ((await res.json()) as FeedState) : null;
    } catch {
        return null;
    }
}

const writeState = (s: FeedState) =>
    putR2(messagesBucket(), STATE_KEY, new TextEncoder().encode(JSON.stringify(s)).buffer as ArrayBuffer, "application/json");

// ── Building ───────────────────────────────────────────────────────────────

const rupees = (paise: number) => `${(paise / 100).toFixed(2)} INR`;
const plain = (s: string | null, max: number) =>
    (s ?? "").replace(/<[^>]*>/g, " ").replace(/[*_#`>]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const csv = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

type FeedItem = {
    id: string;
    title: string;
    description: string;
    link: string;
    image: string;
    more: string[];
    availability: ShopProductPublic["stockStatus"];
    /** Regular price; `sale` set only when the shop sells below it (MRP above the price). */
    price: number;
    sale: number | null;
    brand: string | null;
    mpn: string | null;
    /** The maker's EAN / UPC — never our own shop barcode. */
    gtin: string | null;
    type: string;
    /** Chargeable grams — the weight the checkout quotes on, so Google's by-weight charges match it. */
    grams: number;
};

type FeedExtra = { brand: string | null; mpn: string | null; gtin: string | null; grams: number };

function toItem(p: ShopProductPublic, extra: FeedExtra | undefined): FeedItem | null {
    const image = p.imageUrl ?? p.galleryUrls[0];
    if (!image || p.pricePaise <= 0) return null; // Google and Meta refuse both
    const discounted = p.mrpPaise != null && p.mrpPaise > p.pricePaise;
    return {
        id: String(p.id),
        title: plain(p.displayName, 150),
        description: plain(p.description, 5000) || plain(p.displayName, 150),
        link: `${COMPANY_DETAILS.sites.shop}${productPath(p)}`,
        image,
        more: p.galleryUrls.filter((u) => u !== image).slice(0, 10),
        availability: p.stockStatus,
        price: discounted ? p.mrpPaise! : p.pricePaise,
        sale: discounted ? p.pricePaise : null,
        brand: extra?.brand ?? null,
        mpn: extra?.mpn ?? null,
        gtin: extra?.gtin ?? null,
        type: [...p.categoryPath].reverse().concat(p.category).join(" > "),
        grams: extra?.grams ?? DEFAULT_ITEM_WEIGHT_GRAMS,
    };
}

function googleXml(items: FeedItem[]): string {
    const body = items
        .map((i) =>
            [
                "<item>",
                `<g:id>${xml(i.id)}</g:id>`,
                `<g:title>${xml(i.title)}</g:title>`,
                `<g:description>${xml(i.description)}</g:description>`,
                `<g:link>${xml(i.link)}</g:link>`,
                `<g:image_link>${xml(i.image)}</g:image_link>`,
                ...i.more.map((u) => `<g:additional_image_link>${xml(u)}</g:additional_image_link>`),
                `<g:availability>${i.availability}</g:availability>`,
                `<g:price>${rupees(i.price)}</g:price>`,
                ...(i.sale != null ? [`<g:sale_price>${rupees(i.sale)}</g:sale_price>`] : []),
                `<g:condition>new</g:condition>`,
                ...(i.brand ? [`<g:brand>${xml(i.brand)}</g:brand>`] : []),
                // The maker's barcode is how Google matches us to other sellers of the same product;
                // brand + model number helps too. With neither, say so.
                ...(i.gtin ? [`<g:gtin>${xml(i.gtin)}</g:gtin>`] : []),
                ...(i.brand && i.mpn ? [`<g:mpn>${xml(i.mpn)}</g:mpn>`] : []),
                ...(!i.gtin && !(i.brand && i.mpn) ? [`<g:identifier_exists>no</g:identifier_exists>`] : []),
                ...(i.type ? [`<g:product_type>${xml(i.type)}</g:product_type>`] : []),
                `<g:shipping_weight>${i.grams} g</g:shipping_weight>`,
                "</item>",
            ].join(""),
        )
        .join("\n");
    return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
<channel>
<title>${xml(COMPANY_DETAILS.brandName)}</title>
<link>${xml(COMPANY_DETAILS.sites.shop)}</link>
<description>${xml(COMPANY_DETAILS.tagline)}</description>
${body}
</channel>
</rss>
`;
}

const META_AVAILABILITY: Record<FeedItem["availability"], string> = {
    in_stock: "in stock",
    out_of_stock: "out of stock",
    backorder: "available for order",
};

function metaCsv(items: FeedItem[]): string {
    const head = "id,title,description,availability,condition,price,sale_price,link,image_link,additional_image_link,brand,mpn,gtin,product_type";
    const rows = items.map((i) =>
        [
            i.id, i.title, i.description, META_AVAILABILITY[i.availability], "new", rupees(i.price), i.sale != null ? rupees(i.sale) : "",
            i.link, i.image, i.more.join(","), i.brand ?? COMPANY_DETAILS.brandName, i.mpn ?? "", i.gtin ?? "", i.type,
        ]
            .map(csv)
            .join(","),
    );
    return [head, ...rows].join("\n") + "\n";
}

/**
 * In-store stock for Free local listings. Only what is on the shelf is "in stock":
 * a backorder is orderable online but not in the shop today. No price — the
 * store sells at the online price, which Google takes from the online feed.
 */
function googleLocalXml(items: FeedItem[], storeCode: string): string {
    const body = items
        .map(
            (i) =>
                `<item><g:store_code>${xml(storeCode)}</g:store_code><g:id>${xml(i.id)}</g:id>` +
                `<g:availability>${i.availability === "in_stock" ? "in_stock" : "out_of_stock"}</g:availability></item>`,
        )
        .join("\n");
    return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
<channel>
<title>${xml(COMPANY_DETAILS.brandName)} — in store</title>
<link>${xml(COMPANY_DETAILS.sites.shop)}</link>
<description>${xml(COMPANY_DETAILS.brandName)} in-store stock</description>
${body}
</channel>
</rss>
`;
}

/**
 * The store code — Settings → App Settings → Google Business Profile → Store
 * code first (a DB value, so the shop server needs no Google keys), else read
 * from the connected listing — or why the local file cannot be built. Never
 * throws: the online feeds go out regardless.
 */
async function storeCodeOrProblem(): Promise<{ storeCode: string | null; localProblem: string | null }> {
    const saved = (await appSetting("GOOGLE_STORE_CODE"))?.trim();
    if (saved) return { storeCode: saved, localProblem: null };
    try {
        const storeCode = await googleStoreCode();
        return storeCode
            ? { storeCode, localProblem: null }
            : { storeCode: null, localProblem: "The Business Profile has no store code — set one in Business Profile → Edit profile → Advanced settings → Store code." };
    } catch (e) {
        return { storeCode: null, localProblem: e instanceof Error ? e.message : String(e) };
    }
}

/** Read the shop's list once and write every file. Returns how many products went in. */
async function rebuild(hash: string, knownLocal?: { storeCode: string | null; localProblem: string | null }): Promise<FeedState> {
    const products = await loadStorefrontProducts();
    const ids = products.map((p) => p.id);
    const [extras, bundles, shiprocket] = await Promise.all([
        prisma.invProduct.findMany({
            where: { id: { in: ids } },
            select: {
                id: true, modelNo: true, brand: { select: { name: true } },
                weightGrams: true, lengthCm: true, breadthCm: true, heightCm: true,
                codes: { where: { kind: { in: ["EAN", "UPC"] } }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select: { kind: true, value: true } },
            },
        }),
        loadBundleShopMap(prisma, ids),
        loadDeliveryMethod("SHIPROCKET"),
    ]);
    // Same fallback the checkout quote uses for a product with no weight.
    const fallbackGrams =
        Number((shiprocket?.configJson as ShiprocketConfig | undefined)?.defaultItemWeightGrams) || DEFAULT_ITEM_WEIGHT_GRAMS;
    const byId = new Map<number, FeedExtra>(
        extras.map((e) => {
            const bundle = bundles.get(e.id);
            const grams = bundle ? bundleChargeableGrams(bundle, fallbackGrams) : chargeableUnitGrams(e, fallbackGrams);
            return [e.id, { brand: e.brand?.name ?? null, mpn: e.modelNo?.trim() || null, gtin: makerGtin(e.codes), grams }];
        }),
    );
    const items = products.map((p) => toItem(p, byId.get(p.id))).filter((i): i is FeedItem => i !== null);

    const local = knownLocal?.storeCode ? knownLocal : await storeCodeOrProblem();

    const enc = (s: string) => new TextEncoder().encode(s).buffer as ArrayBuffer;
    await Promise.all([
        putR2(messagesBucket(), FEED_FILES.google.key, enc(googleXml(items)), FEED_FILES.google.type),
        putR2(messagesBucket(), FEED_FILES.meta.key, enc(metaCsv(items)), FEED_FILES.meta.type),
        ...(local.storeCode
            ? [putR2(messagesBucket(), FEED_FILES.googleLocal.key, enc(googleLocalXml(items, local.storeCode)), FEED_FILES.googleLocal.type)]
            : []),
    ]);
    const now = new Date().toISOString();
    const state: FeedState = { day: today(), hash, builtAt: now, checkedAt: now, count: items.length, version: FEED_VERSION, ...local };
    await writeState(state);
    return state;
}

/**
 * Make sure today's files stand, by the once-a-day rule, and return the state.
 * `force` (the office's "Rebuild now") skips the day gate and the hash check.
 */
export async function ensureFeeds(force = false): Promise<FeedState> {
    if (!isR2Configured()) throw new Error("File storage (R2) is not set up on this server.");
    const state = await readState();
    // A state from an older version (the day a new file ships) is rebuilt once.
    const current = state !== null && state.version === FEED_VERSION;
    // Built today with every file → nothing to do.
    if (!force && current && state.day === today() && state.storeCode) return state;

    // google-local.xml missing (no store code yet): look for one on every fetch,
    // not once a day — a saved App Setting costs a cached read, so the file
    // appears on the first fetch after the owner fills the box.
    let local: Awaited<ReturnType<typeof storeCodeOrProblem>> | undefined;
    if (!force && current && !state.storeCode) {
        local = await storeCodeOrProblem();
        if (!local.storeCode && state.day === today()) {
            if (local.localProblem === state.localProblem) return state;
            const noted: FeedState = { ...state, ...local };
            await writeState(noted);
            return noted;
        }
    }

    const hash = await inputsHash();
    // Unchanged products keep the files; the products are read again only when
    // they changed or a store code has just turned up.
    if (!force && current && state.hash === hash) {
        if (state.storeCode || !local?.storeCode) {
            const checked: FeedState = { ...state, ...local, day: today(), checkedAt: new Date().toISOString() };
            await writeState(checked);
            return checked;
        }
    }
    return rebuild(hash, local);
}

/** A short signed link to one stored feed file — where the public route redirects. */
export const feedFileLink = (kind: FeedKind) =>
    presignR2({ bucket: messagesBucket(), key: FEED_FILES[kind].key, method: "GET", expiresSec: LINK_SECONDS });

/** The stored state only — no hash, no rebuild. For the office page. */
export const feedState = () => (isR2Configured() ? readState() : Promise.resolve(null));
