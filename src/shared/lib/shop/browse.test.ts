import assert from "node:assert/strict";
import { test } from "node:test";
import type { ShopProductPublic } from "@/shared/lib/shop/productPublic";
import { browseParams, browseProducts, forCatalogue, inStockFirst, NO_FILTERS, readBrowseParams, type BrowseQuery } from "./browse";

const p = (id: number, rupees: number, orderable = true, more: Partial<ShopProductPublic> = {}) =>
    ({
        id, slug: null, displayName: `Mouse ${id}`, description: null, category: "Mouse", categoryPath: [], specs: {}, galleryUrls: [`g${id}`],
        imageUrl: null, badge: null, mrpPaise: null, pricePaise: rupees * 100, orderable, stockStatus: orderable ? "in_stock" : "out_of_stock", ...more,
    }) as unknown as ShopProductPublic;
const list = [p(1, 500, false), p(2, 300), p(3, 100, false), p(4, 900, true, { badge: "Hot" }), p(5, 200, true, { category: "Ink", displayName: "Ink 5" })];
const all: BrowseQuery = { q: "", sort: "relevance", ...NO_FILTERS };
const ids = (b: Partial<BrowseQuery>, offset = 0, limit = 10) => browseProducts(list, { ...all, ...b }, offset, limit).items.map((x) => x.id);

test("in stock first in every sort, sold out after", () => {
    assert.deepEqual(ids({}), [4, 2, 5, 1, 3]);
    assert.deepEqual(ids({ sort: "price-asc" }), [5, 2, 4, 3, 1]);
    assert.deepEqual(ids({ sort: "price-desc" }), [4, 2, 5, 1, 3]);
});

test("parts join into the whole list, and the count is of the whole list", () => {
    assert.deepEqual([...ids({}, 0, 2), ...ids({}, 2, 2), ...ids({}, 4, 2)], ids({}));
    assert.equal(browseProducts(list, all, 0, 2).total, 5);
});

test("search and filters look at every product; a card carries one photo and no specs", () => {
    assert.deepEqual(ids({ q: "ink" }), [5]);
    assert.deepEqual(ids({ categories: ["Mouse"], inStockOnly: true }), [4, 2]);
    const card = browseProducts(list, { ...all, q: "ink" }, 0, 1).items[0]!;
    assert.equal(card.imageUrl, "g5");
    assert.equal("specs" in card, false);
});

test("a query survives the address", () => {
    const b: BrowseQuery = { q: "a4 & ink", categories: ["Ink, Toner", "Mouse"], priceIds: ["p0"], discountMin: 20, inStockOnly: true, sort: "name" };
    assert.deepEqual(readBrowseParams(new URLSearchParams(browseParams(b))), b);
    assert.deepEqual(readBrowseParams(new URLSearchParams("sort=junk&discount=x")), all);
});

test("a website list drops sold-out products, unless that is all it has", () => {
    assert.deepEqual(forCatalogue(list).map((x) => x.id), [2, 4, 5]);
    assert.deepEqual(forCatalogue([list[0]!, list[2]!]).map((x) => x.id), [1, 3]);
    assert.deepEqual(inStockFirst(list).map((x) => x.id), [2, 4, 5, 1, 3]);
});
