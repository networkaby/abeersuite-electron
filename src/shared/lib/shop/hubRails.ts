import type { ShopProductPublic } from "@/shared/lib/shop/productPublic";
import { dailyPick, type BrowseTile } from "@/shared/lib/shop/browseTiles";
import { pickDeals, pickFeatured } from "@/shared/lib/shop/storefrontProducts";

/** Cards in a shop-wide row (deals, best sellers…) and in one collection's row. */
const RAIL_SIZE = 8;
const COLLECTION_RAIL_SIZE = 12;
/** How many of the biggest collections get a row of their own. */
const COLLECTION_RAILS = 10;
/** A row with fewer cards than this looks emptier than no row. */
const RAIL_MIN = 4;
/** The "Under ₹500" row. */
export const BUDGET_PAISE = 500_00;

export type MoreRows = {
    bestSellers: ShopProductPublic[];
    budget: ShopProductPublic[];
    collections: { name: string; href: string; items: ShopProductPublic[] }[];
};

/** The two rows /shop draws itself: today's deals, then picks that are not among them. */
export function buildHubTopRows(products: ShopProductPublic[], todayIso: string) {
    const deals = pickDeals(products, RAIL_SIZE);
    const inDeals = new Set(deals.map((p) => p.id));
    const rest = products.filter((p) => p.orderable && !inDeals.has(p.id));
    return { deals, picks: dailyPick(pickFeatured(rest, 32), RAIL_SIZE, todayIso, "shop-picks", 0) };
}

/**
 * The extra product rows shared by the home page and /shop. Rows are filled in
 * order and a product already shown — in `shown` or an earlier row — is left
 * out, so the page never repeats itself. Seeded by the date: one stable page a
 * day for every visitor and Google.
 */
export function buildMoreRows(
    products: ShopProductPublic[],
    bestSellers: ShopProductPublic[],
    todayIso: string,
    shown: Iterable<number>,
    /** Collection tiles, biggest first. */
    collections: BrowseTile[]
): MoreRows {
    const taken = new Set(shown);
    const free = (list: ShopProductPublic[]) => list.filter((p) => p.orderable && !taken.has(p.id));
    const row = (list: ShopProductPublic[]) => {
        if (list.length < RAIL_MIN) return [];
        for (const p of list) taken.add(p.id);
        return list;
    };

    const sellers = row(free(bestSellers).slice(0, RAIL_SIZE));
    const budget = row(
        dailyPick(free(products).filter((p) => p.pricePaise <= BUDGET_PAISE), RAIL_SIZE, todayIso, "shop-budget", 0)
    );
    // Collections overlap (a mouse sits in Office and in Home), so the smallest
    // picks first — else the big ones take its few products — and the rows are
    // then shown in the order given.
    const rows = new Map<string, ShopProductPublic[]>();
    for (const t of collections.slice(0, COLLECTION_RAILS).reverse()) {
        const items = free(products).filter((p) => p.collections.includes(t.name));
        rows.set(t.name, row(dailyPick(items, COLLECTION_RAIL_SIZE, todayIso, `shop-col-${t.name}`, 0)));
    }
    return {
        bestSellers: sellers,
        budget,
        collections: collections.flatMap((t) => {
            const items = rows.get(t.name) ?? [];
            return items.length > 0 ? [{ name: t.name, href: t.href, items }] : [];
        }),
    };
}
