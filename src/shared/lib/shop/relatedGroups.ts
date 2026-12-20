import type { ShopCardProduct, ShopProductPublic } from "@/shared/lib/shop/productPublic";

/** A listing smaller than this gets "You may also like" groups below it. */
export const RELATED_FILL = 12;
/** Most products one related group shows before its "See all". */
const RELATED_PER_GROUP = 6;

export type RelatedGroup<P extends ShopCardProduct = ShopCardProduct> = {
    category: string;
    total: number;
    items: P[];
    /** The group's own page — set when its products are not in the listing being filtered. */
    href?: string;
};

const inStockFirst = (a: ShopProductPublic, b: ShopProductPublic) =>
    Number(b.stockStatus === "in_stock") - Number(a.stockStatus === "in_stock") ||
    a.displayName.localeCompare(b.displayName);

/**
 * Groups to put under a short listing: siblings under the same parent group
 * first, then the same department — in-stock first, a few per group, until the
 * page holds about RELATED_FILL products. Empty when the listing is long enough.
 *
 * Pure. The catalog runs it on its own products as filters narrow them; a
 * category / brand / collection page runs it on the server over the whole
 * cached catalogue, because its own products are all it lists.
 */
export function buildRelatedGroups(shown: ShopProductPublic[], pool: ShopProductPublic[]): RelatedGroup<ShopProductPublic>[] {
    if (shown.length === 0 || shown.length >= RELATED_FILL) return [];
    const shownIds = new Set(shown.map((p) => p.id));
    const shownCats = new Set(shown.map((p) => p.category));
    const parents = new Set(shown.map((p) => p.categoryPath[0]).filter(Boolean));
    const depts = new Set(shown.map((p) => p.department).filter(Boolean));
    const byCat = new Map<string, { rank: number; items: ShopProductPublic[] }>();
    for (const p of pool) {
        if (shownIds.has(p.id) || !p.category || shownCats.has(p.category)) continue;
        const rank = parents.has(p.categoryPath[0]) ? 0 : depts.has(p.department) ? 1 : -1;
        if (rank < 0) continue;
        const e = byCat.get(p.category) ?? { rank, items: [] };
        e.items.push(p);
        byCat.set(p.category, e);
    }
    const out: RelatedGroup<ShopProductPublic>[] = [];
    let room = RELATED_FILL - shown.length;
    for (const [category, e] of [...byCat].sort(
        (a, b) => a[1].rank - b[1].rank || b[1].items.length - a[1].items.length
    )) {
        if (room <= 0) break;
        const items = [...e.items].sort(inStockFirst).slice(0, Math.max(3, Math.min(RELATED_PER_GROUP, room)));
        out.push({ category, total: e.items.length, items });
        room -= items.length;
    }
    return out;
}
