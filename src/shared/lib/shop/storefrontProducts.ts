import { unstable_cache } from "next/cache";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { invProductToPublic, SHOP_PUBLIC_INCLUDE, type ShopProductPublic } from "@/shared/lib/shop/productPublic";
import { loadBarcodeBands } from "@/shared/lib/shop/barcodeBands";
import { loadShopGroupIndex, type ShopGroupIndex } from "@/shared/lib/shop/groupCategory";
import { loadShopPublishRules } from "@/shared/lib/shop/publishRules";
import { loadShopStockPolicy } from "@/shared/lib/shop/stockPolicy";
import { loadBundleShopMap } from "@/modules/inventory/lib/bundlesServer";
import { shopQualification, storefrontQualifiable } from "@/modules/ecommerce/lib/shopQualification";
import { SHOP_LIVE_SHARE_MS } from "@/shared/lib/constants/polling";
import { shareFor } from "@/shared/lib/shareFor";
import { resolveProductAvailability } from "@/modules/ecommerce/lib/shopStock";

/** Everything a customer reads about a product except its price and stock: heavy, changes rarely. */
const CONTENT_SELECT = {
    id: true,
    slug: true,
    name: true,
    shopSubheading: true,
    shopDescription: true,
    shopCategory: true,
    shopBadge: true,
    groupId: true,
    brandId: true,
    variantFamilyId: true,
    modelNo: true,
    imageUrl: true,
    galleryJson: true,
    specsJson: true,
    attrsJson: true,
    photoChecklistJson: true,
    weightGrams: true,
    ...SHOP_PUBLIC_INCLUDE,
} satisfies Prisma.InvProductSelect;

/** Price and stock, and nothing else: read on every visit, so a new column here costs egress. */
const LIVE_SELECT = {
    id: true,
    stock: true,
    reserved: true,
    allowBackorder: true,
    mrpPaise: true,
    savedSalePricePaise: true,
    barcodeManualPaise: true,
    effectiveSalePricePaise: true,
    shopHiddenAt: true,
} satisfies Prisma.InvProductSelect;

type ContentRow = Prisma.InvProductGetPayload<{ select: typeof CONTENT_SELECT }>;
type LiveRow = Prisma.InvProductGetPayload<{ select: typeof LIVE_SELECT }>;

const LISTED = { isListedInShop: true, isActive: true } satisfies Prisma.InvProductWhereInput;
const CATALOGUE_ORDER = [{ shopCategory: "asc" }, { id: "asc" }] satisfies Prisma.InvProductOrderByWithRelationInput[];

/** The owner's shop settings and the bundles' worked-out price and stock.
 *  `readIds` is a started read (`.then` starts a Prisma query, once), so nothing waits in line. */
async function loadSellingContext(readIds: Promise<number[]>) {
    const [bands, rules, policy, ids] = await Promise.all([loadBarcodeBands(), loadShopPublishRules(), loadShopStockPolicy(), readIds]);
    return { bands, rules, policy, bundles: await loadBundleShopMap(prisma, ids, bands) };
}

/** The stock policy (HIDE drops out-of-stock rows), then the publish rules
 *  (never a half-built product, even if the listed flag is stale). */
function toStorefront(
    rows: (ContentRow & LiveRow)[],
    { bands, rules, policy, bundles }: Awaited<ReturnType<typeof loadSellingContext>>,
    groupIndex: ShopGroupIndex,
): ShopProductPublic[] {
    return rows.flatMap((p) => {
        const bundle = bundles.get(p.id);
        const avail = resolveProductAvailability(p, policy, bundle);
        if (!avail.visible) return [];
        const pub = invProductToPublic(p, { bands, avail, groupIndex, bundle });
        return shopQualification(storefrontQualifiable(p, pub, bundle), rules).qualified ? [pub] : [];
    });
}

/**
 * Every product a customer may see, all of it read now — for a brand / category /
 * collection page, /api/shop/products, the sitemap and the product feeds. A page
 * opened by many people uses `loadStorefrontProductsLive` instead.
 */
export async function loadStorefrontProducts(
    opts: { brandId?: number; categoryId?: number; groupIds?: number[] } = {}
): Promise<ShopProductPublic[]> {
    const narrowed = opts.brandId != null || opts.categoryId != null || opts.groupIds != null;
    const reading = prisma.invProduct.findMany({
        where: {
            ...LISTED,
            ...(opts.brandId != null ? { brandId: opts.brandId } : {}),
            // A collection page lists every product in it, main or extra.
            ...(opts.categoryId != null ? { collections: { some: { categoryId: opts.categoryId } } } : {}),
            ...(opts.groupIds != null ? { groupId: { in: opts.groupIds } } : {}),
        },
        select: { ...CONTENT_SELECT, ...LIVE_SELECT },
        orderBy: narrowed ? { id: "asc" } : CATALOGUE_ORDER,
    }).then((rows) => rows);
    const [rows, context, groupIndex] = await Promise.all([
        reading,
        loadSellingContext(reading.then((r) => r.map((p) => p.id))),
        loadShopGroupIndex(),
    ]);
    return toStorefront(rows, context, groupIndex);
}

/** Tag for the cached lists — a change that must show at once (a variant
 *  family or label) calls `revalidateTag(STOREFRONT_PRODUCTS_TAG, { expire: 0 })`. */
export const STOREFRONT_PRODUCTS_TAG = "shop:storefront-products";

/** Products saved together: one saved entry may not pass 2 MB, and over that Next quietly
 *  saves nothing, so every visit would read it all again. 252 products were 0.6 MB. */
const SAVED_TOGETHER = 250;

/** The words of one id range. No price or stock in here, and no rule applied yet: both are
 *  decided live, on each visit. By id, not by page number, so a product never moves between two. */
const loadContentCached = unstable_cache(
    (part: number) => prisma.invProduct.findMany({
        where: { ...LISTED, id: { gte: part * SAVED_TOGETHER, lt: (part + 1) * SAVED_TOGETHER } },
        select: CONTENT_SELECT,
    }),
    ["shop:storefront-words"],
    { revalidate: 300, tags: [STOREFRONT_PRODUCTS_TAG] },
);

/** As a list: the cache is JSON, and a Map would come back empty. */
const loadGroupsCached = unstable_cache(async () => [...await loadShopGroupIndex()], ["shop:storefront-groups"], {
    revalidate: 300,
    tags: [STOREFRONT_PRODUCTS_TAG],
});

/** Price, stock and the shop's own rules now; visits in the same moment share one read. */
const loadLive = shareFor(SHOP_LIVE_SHARE_MS, async () => {
    const reading = prisma.invProduct.findMany({ where: LISTED, select: LIVE_SELECT, orderBy: CATALOGUE_ORDER }).then((rows) => rows);
    const [rows, context] = await Promise.all([reading, loadSellingContext(reading.then((r) => r.map((p) => p.id)))]);
    return { rows, context };
});

/**
 * The same list for every page and API many people open: words and photos from the
 * saved copy, price and stock live. Unlisted since → gone at once; newly listed or
 * edited → when the saved copy is next refreshed. (`unstable_cache` gives the expired
 * copy to the next visitor and refreshes behind it, so price must never go in there.)
 */
export async function loadStorefrontProductsLive(): Promise<ShopProductPublic[]> {
    const live = await loadLive();
    const parts = [...new Set(live.rows.map((r) => Math.floor(r.id / SAVED_TOGETHER)))];
    const [groups, ...content] = await Promise.all([loadGroupsCached(), ...parts.map((n) => loadContentCached(n))]);
    const words = new Map(content.flat().map((c) => [c.id, c]));
    const rows = live.rows.flatMap((now) => {
        const c = words.get(now.id);
        return c ? [{ ...c, ...now }] : [];
    });
    return toStorefront(rows, live.context, new Map(groups));
}

/** The old name, still imported by the 3D shop (loadShop3D.ts) only. */
export const loadStorefrontProductsCached = loadStorefrontProductsLive;

export type StorefrontCategory = { name: string; count: number; fallbackImageUrl: string | null };

/** Categories that have something to show, biggest first, each with a picture
 *  from its first product for when the category has none of its own. */
export function storefrontCategories(products: ShopProductPublic[]): StorefrontCategory[] {
    const byName = new Map<string, ShopProductPublic[]>();
    for (const p of products) byName.set(p.category, [...(byName.get(p.category) ?? []), p]);
    return [...byName]
        .map(([name, inCat]) => ({
            name,
            count: inCat.length,
            fallbackImageUrl: inCat[0]?.galleryUrls[0] ?? inCat[0]?.imageUrl ?? null,
        }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** "Top picks": badged products first, then the rest. */
export function pickFeatured(products: ShopProductPublic[], n = 8): ShopProductPublic[] {
    return [...products]
        .filter((p) => p.badge)
        .concat(products.filter((p) => !p.badge))
        .slice(0, n);
}

function discountPctOf(p: ShopProductPublic): number {
    if (!p.mrpPaise || p.mrpPaise <= p.pricePaise) return 0;
    return (p.mrpPaise - p.pricePaise) / p.mrpPaise;
}

/** "Today's deals": the deepest discounts first. */
export function pickDeals(products: ShopProductPublic[], n = 8): ShopProductPublic[] {
    return [...products]
        .filter((p) => discountPctOf(p) > 0)
        .sort((a, b) => discountPctOf(b) - discountPctOf(a))
        .slice(0, n);
}

export function pickDealOfTheDay(products: ShopProductPublic[]): ShopProductPublic | null {
    const sorted = [...products].sort((a, b) => discountPctOf(b) - discountPctOf(a));
    return sorted[0] ?? null;
}
