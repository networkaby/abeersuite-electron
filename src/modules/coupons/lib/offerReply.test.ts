// Unit tests: the WhatsApp offer reply and the coupon wording. Run with `pnpm test:unit`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildOfferReply, isOfferRequest } from "./offerReply";
import { couponLastDay, couponShareBlock, couponValueText } from "./couponShare";
import { WA_OFFER_REPLY_MAX_CHARS } from "@/shared/lib/constants/whatsapp";
import { builtInCategory, checkBody, fieldsFor, toMetaBody, WA_TEMPLATE_DEFAULTS } from "@/shared/lib/whatsapp/billTemplates";

const c = (o = {}) => ({ code: "SAVE10", benefit: "10% off up to ₹500", channels: "BOTH" as const, minBill: 2000, endsAt: "2026-12-31T18:29:59.999Z", mine: false, ...o });

test("offer words: whole words, any case, plurals", () => {
    for (const t of ["Any discount?", "offer", "OFFERS pls", "coupon code hai", "promo code", "best deal bhai", "sale offer"]) assert.ok(isOfferRequest(t), t);
    for (const t of ["", "is it discounted", "dealer price", "ideal size", "my laptop is ready?", `offer ${"x".repeat(400)}`]) assert.ok(!isOfferRequest(t), t);
});

test("reply lists code, terms, place and how to use", () => {
    const r = buildOfferReply({ greeting: "Hi Rahul", coupons: [c(), c({ code: null, channels: "SHOP", minBill: null, endsAt: null, mine: true })], link: "https://x/c" });
    assert.match(r, /Code: \*SAVE10\* · Minimum bill ₹2,000 · Till 31 Dec 2026\nUse at: our shop counter, website or app/);
    assert.match(r, /\*2\. .*\(just for you\)\nNo code needed, applies by itself\nUse at: our website or app/);
    assert.match(r, /At our counter/);
    assert.match(r, /https:\/\/x\/c$/);
});

test("only counter coupons: no website steps; none: says so", () => {
    assert.doesNotMatch(buildOfferReply({ greeting: "Hi", coupons: [c({ channels: "POS" })], link: "l" }), /website/);
    assert.match(buildOfferReply({ greeting: "Hi", coupons: [], link: "l" }), /No coupon is running/);
});

test("a long list stays inside WhatsApp's limit and counts the rest", () => {
    const r = buildOfferReply({ greeting: "Hi", coupons: Array.from({ length: 80 }, () => c()), link: "l" });
    assert.ok(r.length <= WA_OFFER_REPLY_MAX_CHARS);
    assert.match(r, /…and \d+ more\./);
});

test("last usable day, shop time", () => {
    assert.equal(couponLastDay("2026-12-31T18:29:59.999Z"), "31 Dec 2026"); // 31 Dec 23:59:59 IST
    assert.equal(couponLastDay("2026-12-30T18:30:00.000Z"), "30 Dec 2026"); // saved as 31 Dec 00:00 IST
});

test("share is blocked when the coupon would not work", () => {
    const now = new Date("2026-12-19T06:00:00Z");
    const ok = { isActive: true, startsAt: null, endsAt: null, totalUsageLimit: 5 };
    assert.equal(couponShareBlock(ok, 4, now), null);
    assert.match(couponShareBlock(ok, 5, now)!, /fully used/);
    assert.match(couponShareBlock({ ...ok, isActive: false }, 0, now)!, /switched off/);
    assert.match(couponShareBlock({ ...ok, endsAt: "2026-12-18T00:00:00Z" }, 0, now)!, /expired/);
    assert.match(couponShareBlock({ ...ok, startsAt: "2026-12-20T00:00:00Z" }, 0, now)!, /not started/);
});

test("free-item and buy-get wording names the item", () => {
    assert.equal(couponValueText({ type: "FREE_ITEM", freeQty: 1, freeProduct: { name: "Mouse" } }), "Free Mouse");
    assert.equal(couponValueText({ type: "BOGO", buyQty: 2, getQty: 1, buyProduct: { name: "Cable" } }), "Buy 2 Cable get 1 Cable free");
    assert.equal(couponValueText({ type: "BOGO", buyQty: 1, getQty: 1, freeDiscountPct: 50 }), "Buy 1 get 1 at 50% off");
});

test("the coupon template passes our Meta checks and fills every field", () => {
    for (const k of ["COUPON", "COUPON_OFFERS"] as const) assert.deepEqual(checkBody(WA_TEMPLATE_DEFAULTS[k], k), []);
    assert.equal(builtInCategory("COUPON"), "MARKETING");
    assert.equal(builtInCategory("SALE"), "UTILITY");
    assert.doesNotMatch(toMetaBody(WA_TEMPLATE_DEFAULTS.COUPON.body), /\{[a-z]/i);
    assert.ok(!fieldsFor("SALE").some((f) => f.key === "code"));
});
