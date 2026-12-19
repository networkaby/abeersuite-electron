import type { ShopProductPublic } from "@/shared/lib/shop/productPublic";
import { dailyPick } from "@/shared/lib/shop/browseTiles";
import { pickDeals, pickFeatured, storefrontCategories } from "@/shared/lib/shop/storefrontProducts";

/** Cards in a shop-wide row (deals, best sellers…) and in one category's row. */
const RAIL_SIZE = 8;
const CATEGORY_RAIL_SIZE = 12;
/** How many of the biggest categories get a row of their own. */
const CATEGORY_RAILS = 4;
/** A row with fewer cards than this looks emptier than no row. */
const RAIL_MIN = 4;
/** The "Under ₹500" row. */
export const BUDGET_PAISE = 500_00;

export type MoreRows = {
    bestSellers: ShopProductPublic[];
    budget: ShopProductPublic[];
    categories: { name: string; items: ShopProductPublic[] }[];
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
    shown: Iterable<number>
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
    const categories: MoreRows["categories"] = [];
    for (const c of storefrontCategories(products)) {
        if (categories.length >= CATEGORY_RAILS) break;
        const items = row(
            dailyPick(free(products).filter((p) => p.category === c.name), CATEGORY_RAIL_SIZE, todayIso, `shop-cat-${c.name}`, 0)
        );
        if (items.length > 0) categories.push({ name: c.name, items });
    }
    return { bestSellers: sellers, budget, categories };
}
