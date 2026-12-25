import { buildPriceBands, discountPct, matchesQuery, type PriceBand } from "@/shared/lib/shop/catalogFilters";
import { toCardProduct, type ShopCardProduct, type ShopProductPublic } from "@/shared/lib/shop/productPublic";

/**
 * What a shop list shows, and in which order. Pure: the server filters the whole
 * catalogue and sends one part; the phone only holds what it draws.
 */

/** What can be ordered first; each half keeps its order. */
export function inStockFirst<T extends { orderable: boolean }>(products: T[]): T[] {
    return [...products.filter((p) => p.orderable), ...products.filter((p) => !p.orderable)];
}

/**
 * The website's lists leave sold-out products out (owner, 2026-12-25); their own page
 * still opens, so Google never meets a 404. A list with nothing in stock shows what it
 * has instead: an empty category page would drop out of Google.
 */
export function forCatalogue<T extends { orderable: boolean }>(products: T[]): T[] {
    const ready = products.filter((p) => p.orderable);
    return ready.length > 0 ? ready : products;
}

export const BROWSE_SORTS = [
    { id: "relevance", label: "Relevance" },
    { id: "price-asc", label: "Price — low to high" },
    { id: "price-desc", label: "Price — high to low" },
    { id: "discount", label: "Discount" },
    { id: "name", label: "Name A–Z" },
] as const;
export type BrowseSort = (typeof BROWSE_SORTS)[number]["id"];

export type BrowseFilters = { categories: string[]; priceIds: string[]; discountMin: number | null; inStockOnly: boolean };
export const NO_FILTERS: BrowseFilters = { categories: [], priceIds: [], discountMin: null, inStockOnly: false };

export type BrowseQuery = BrowseFilters & { q: string; sort: BrowseSort };
export type BrowsePart = { items: ShopCardProduct[]; total: number };

export function browseParams(b: BrowseQuery): string {
    const sp = new URLSearchParams();
    if (b.q) sp.set("q", b.q);
    b.categories.forEach((c) => sp.append("category", c));
    b.priceIds.forEach((id) => sp.append("price", id));
    if (b.discountMin != null) sp.set("discount", String(b.discountMin));
    if (b.inStockOnly) sp.set("stock", "1");
    if (b.sort !== "relevance") sp.set("sort", b.sort);
    return sp.toString();
}

export function readBrowseParams(sp: URLSearchParams): BrowseQuery {
    const discount = Number(sp.get("discount"));
    return {
        q: sp.get("q") ?? "",
        categories: sp.getAll("category"),
        priceIds: sp.getAll("price"),
        discountMin: discount > 0 ? discount : null,
        inStockOnly: sp.get("stock") === "1",
        sort: BROWSE_SORTS.find((s) => s.id === sp.get("sort"))?.id ?? "relevance",
    };
}

/** The choices the filter sheet offers for a search — from every match, not only the part sent. */
export function browseFacets(products: ShopProductPublic[], q: string): { categories: string[]; priceBands: PriceBand[] } {
    const searched = products.filter((p) => matchesQuery(p, q));
    return { categories: [...new Set(searched.map((p) => p.category))].sort(), priceBands: buildPriceBands(searched) };
}

const ORDER: Record<BrowseSort, (a: ShopProductPublic, b: ShopProductPublic) => number> = {
    "price-asc": (a, b) => a.pricePaise - b.pricePaise,
    "price-desc": (a, b) => b.pricePaise - a.pricePaise,
    discount: (a, b) => discountPct(b) - discountPct(a),
    name: (a, b) => a.displayName.localeCompare(b.displayName),
    // Badged products first, then the catalogue's own order.
    relevance: (a, b) => Number(!!b.badge) - Number(!!a.badge),
};

export function browseProducts(products: ShopProductPublic[], b: BrowseQuery, offset: number, limit: number): BrowsePart {
    const searched = products.filter((p) => matchesQuery(p, b.q));
    const bands = b.priceIds.length > 0 ? buildPriceBands(searched).filter((x) => b.priceIds.includes(x.id)) : [];
    const list = searched.filter(
        (p) =>
            (b.categories.length === 0 || b.categories.includes(p.category)) &&
            (bands.length === 0 || bands.some((x) => p.pricePaise >= x.minPaise && (x.maxPaise == null || p.pricePaise < x.maxPaise))) &&
            (b.discountMin == null || discountPct(p) >= b.discountMin) &&
            (!b.inStockOnly || p.stockStatus === "in_stock")
    );
    return { items: inStockFirst(list.sort(ORDER[b.sort])).slice(offset, offset + limit).map(toCardProduct), total: list.length };
}
