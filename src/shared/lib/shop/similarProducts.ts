import type { ShopProductPublic } from "@/shared/lib/shop/productPublic";
import type { ShopGroupIndex } from "@/shared/lib/shop/groupTree";
import { sharedCollections } from "@/shared/lib/shop/productRelations";

/**
 * "Similar products" — substitutes for the item being viewed.
 *
 * Similarity is the product's **office Group**, and deliberately the EXACT
 * group, not its root. Root-matching would put every mouse, keyboard, cabinet
 * and monitor on one page together (they all root at "IT Products"), which is a
 * department, not a similarity. A shopper looking at a mouse wants other mice.
 *
 * Thin leaves are handled by **widening up the ancestor chain**, one rung at a
 * time, until the row is full: exact group → parent's whole subtree → its
 * parent's, and so on. So a group holding two items still fills its row, but
 * with its nearest neighbours rather than a department-wide dump.
 *
 * Within each rung, items sharing more **collections** with the product come
 * first — a gaming keyboard shows gaming keyboards before plain ones, without
 * a separate subgroup. Collections as a bridge to OTHER groups (cross-sell)
 * live in productRelations.ts.
 *
 * This is NOT cross-sell. A printer's ink is a *different* group and can never
 * be reached from here — that is the separate, hand-curated "related products"
 * axis. See PROJECT_BRAIN.
 */

/** How many "More like this" cards a product page shows. */
export const SIMILAR_PRODUCTS_LIMIT = 12;

/** Picked from the catalogue the page already has (`loadStorefrontProductsLive`), so it reads nothing itself. */
export function similarProducts(
    product: Pick<ShopProductPublic, "id" | "groupId" | "collections">,
    catalogue: ShopProductPublic[],
    groupIndex: ShopGroupIndex,
    limit = SIMILAR_PRODUCTS_LIMIT
): ShopProductPublic[] {
    if (product.groupId == null) return [];
    const mine = new Set(product.collections);
    // Nearest first: the exact group, then each ancestor with everything under it.
    const rungs = [product.groupId, ...(groupIndex.get(product.groupId)?.ancestors ?? []).map((a) => a.id)];
    const rungOf = (p: ShopProductPublic) => {
        if (p.groupId == null) return -1;
        if (p.groupId === product.groupId) return 0;
        const under = new Set([p.groupId, ...(groupIndex.get(p.groupId)?.ancestors ?? []).map((a) => a.id)]);
        return rungs.findIndex((id, i) => i > 0 && under.has(id));
    };
    return catalogue
        .flatMap((p) => {
            const rung = p.id === product.id ? -1 : rungOf(p);
            return rung < 0 ? [] : [{ p, rung, shared: sharedCollections(p, mine) }];
        })
        .sort((a, b) => a.rung - b.rung || b.shared - a.shared || a.p.id - b.p.id)
        .slice(0, limit)
        .map(({ p }) => p);
}
