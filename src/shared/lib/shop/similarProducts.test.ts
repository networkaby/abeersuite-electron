import assert from "node:assert/strict";
import { test } from "node:test";
import type { ShopProductPublic } from "@/shared/lib/shop/productPublic";
import type { ShopGroupIndex } from "@/shared/lib/shop/groupTree";
import { similarProducts } from "./similarProducts";

// 1 IT Products › 2 Mouse › 3 Wireless mouse; 1 › 4 Keyboard; 9 CCTV
const anc = (...ids: number[]) => ids.map((id) => ({ id, name: `g${id}`, slug: null }));
const groups: ShopGroupIndex = new Map(
    [{ id: 1, a: [] as number[] }, { id: 2, a: [1] }, { id: 3, a: [2, 1] }, { id: 4, a: [1] }, { id: 9, a: [] }]
        .map(({ id, a }) => [id, { id, name: `g${id}`, slug: null, ancestors: anc(...a) }]),
);
const p = (id: number, groupId: number | null, ...collections: string[]) => ({ id, groupId, collections }) as ShopProductPublic;
const list = [p(14, 4), p(13, 9), p(12, 3), p(11, 2), p(10, 2, "Gaming"), p(5, 2), p(1, 2, "Gaming"), p(15, null)];

test("own group first (shared collections ahead), then wider, never another department", () => {
    assert.deepEqual(similarProducts(list[6]!, list, groups).map((x) => x.id), [10, 5, 11, 12, 14]);
});

test("the limit holds, and a product without a group has none", () => {
    assert.deepEqual(similarProducts(list[6]!, list, groups, 2).map((x) => x.id), [10, 5]);
    assert.deepEqual(similarProducts(list[7]!, list, groups), []);
});
