// Unit tests: the WhatsApp offer reply and the coupon wording. Run with `pnpm test:unit`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildOfferCaption, buildOfferReply, isOfferRequest } from "./offerReply";
import { couponLastDay, couponShareBlock, couponValueText, couponTerms, couponCardTitle, couponHowTo, couponItemsText } from "./couponShare";
import { WA_OFFER_REPLY_MAX_CHARS } from "@/shared/lib/constants/whatsapp";
import { builtInCategory, checkBody, fieldsFor, toMetaBody, WA_TEMPLATE_DEFAULTS } from "@/shared/lib/whatsapp/billTemplates";

const c = (o = {}) => ({ code: "SAVE10", auto: false, benefit: "10% off up to ₹500", items: "Only on Printers", channels: "BOTH" as const, minBill: 2000, endsAt: "2026-12-31T18:29:59.999Z", mine: false, ...o });

test("offer words: whole words, any case, plurals", () => {
    for (const t of ["Any discount?", "offer", "OFFERS pls", "coupon code hai", "promo code", "best deal bhai", "sale offer"]) assert.ok(isOfferRequest(t), t);
    for (const t of ["", "is it discounted", "dealer price", "ideal size", "my laptop is ready?", `offer ${"x".repeat(400)}`]) assert.ok(!isOfferRequest(t), t);
});

test("reply lists code, terms, place and how to use", () => {
    const r = buildOfferReply({ greeting: "Hi Rahul", coupons: [c(), c({ code: null, channels: "SHOP", minBill: null, endsAt: null, mine: true })], link: "https://x/c", phone: "+911" });
    assert.match(r, /\*1\. 10% off up to ₹500\*\nOnly on Printers\n🎟️ CODE: \*SAVE10\*\nMinimum bill ₹2,000 · Till 31 Dec 2026\nUse at: our shop counter, website or app/);
    assert.match(r, /\*2\. .*\(just for you\)\nOnly on Printers\nNo code needed, applies by itself\nUse at: our website or app/);
    assert.match(r, /At our counter/);
    assert.match(r, /https:\/\/x\/c\nNeed help\? Call us at \+911$/);
});

test("an auto coupon with a code shows the code and says it also applies by itself", () => {
    assert.match(buildOfferReply({ greeting: "Hi", coupons: [c({ auto: true })], link: "l", phone: "p" }), /CODE: \*SAVE10\*\nAlso applies by itself\n/);
});

test("three coupons fit a WhatsApp button message", () => {
    assert.ok(buildOfferReply({ greeting: "Hi Rahul Sharma 👋 Here are the offers for you at Network Service:", coupons: [c(), c(), c({ auto: true })], link: "https://shop.networkservice.in/portal/coupons", phone: "+918876996996" }).length <= 1024);
});

test("only counter coupons: no website steps; none: says so", () => {
    assert.doesNotMatch(buildOfferReply({ greeting: "Hi", coupons: [c({ channels: "POS" })], link: "l", phone: "+911" }), /website/);
    assert.match(buildOfferReply({ greeting: "Hi, no coupon", coupons: [], link: "l", phone: "+911" }), /^Hi, no coupon\n\nOur team will reply/);
    const caption = buildOfferCaption({ greeting: "Hi", coupons: [c()], phone: "+911" });
    assert.match(caption, /tap Apply at checkout/);
    assert.doesNotMatch(caption, /SAVE10|10%/); // the picture says it
});

test("a long list stays inside WhatsApp's limit and counts the rest", () => {
    const r = buildOfferReply({ greeting: "Hi", coupons: Array.from({ length: 80 }, () => c()), link: "l", phone: "+911" });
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

test("T&C: only what the card does not show, on one line", () => {
    const base = { type: "PERCENT", applyMode: "CODE", code: "A", eligibility: "ANY", ownerAccountId: null, perCustomerLimit: null, totalUsageLimit: null, stackable: true, stackScope: "BILL", independent: false } as const;
    assert.equal(couponTerms(base, null), "No other condition");
    assert.equal(
        couponTerms({ ...base, stackable: false, perCustomerLimit: 1 }, 5),
        "One use per customer · Not with level discount or points · Total discount on a bill is up to 5%",
    );
    // A free gift on top keeps the other discounts and is outside the cap.
    assert.equal(couponTerms({ ...base, type: "FREE_ITEM", independent: true, stackable: false }, 5), "No other condition");
});

test("items line comes from the coupon's own rules", () => {
    const on = (name: string) => ({ kind: "INCLUDE", group: { name } }), off = (name: string) => ({ kind: "EXCLUDE", group: { name } });
    const items = (rules: Parameters<typeof couponItemsText>[0]["rules"]) => couponItemsText({ type: "PERCENT", rules });
    assert.equal(items([]), "On all items");
    assert.equal(items([on("Printers"), on("CCTV Cameras")]), "Only on Printers, CCTV Cameras");
    assert.equal(items([off("Laptops")]), "All items except Laptops");
    assert.equal(items([on("CCTV"), off("Cables")]), "Only on CCTV, except Cables");
    assert.equal(items([{ kind: "INCLUDE", brand: { name: "Canon" }, group: { name: "Printers" } }]), "Only on Canon Printers");
    assert.equal(items(["A", "B", "C", "D"].map(on)), "Only on A, B, C and more");
    // A free gift ignores the item rules: the whole bill counts.
    assert.equal(couponItemsText({ type: "FREE_ITEM", freeProduct: { name: "Bag" }, rules: [on("Printers")] }), "On any purchase");
    assert.equal(couponItemsText({ type: "BOGO", buyProduct: { name: "Cable" }, rules: [] }), "When you buy Cable");
});

test("how to use: a private code has to be typed", () => {
    const base = { channels: "BOTH", applyMode: "CODE", isPrivate: false, ownerAccountId: null } as const;
    assert.match(couponHowTo(base), /counter.*tap Apply/);
    assert.match(couponHowTo({ ...base, isPrivate: true }), /enter the code/);
    assert.match(couponHowTo({ ...base, isPrivate: true, ownerAccountId: 4 }), /tap Apply/);
    assert.doesNotMatch(couponHowTo({ ...base, channels: "POS" }), /website/);
});

test("the card shows the offer big and the item under it", () => {
    assert.deepEqual(couponCardTitle({ type: "PERCENT", percentOff: 10, maxDiscountAmt: 500 }), { big: "10% off", small: "up to ₹500" });
    assert.deepEqual(couponCardTitle({ type: "FREE_ITEM", freeQty: 1, freeProduct: { name: "Laptop Bag" } }), { big: "Free gift", small: "Laptop Bag" });
    assert.deepEqual(couponCardTitle({ type: "BOGO", buyQty: 2, getQty: 1, buyProduct: { name: "Cable" } }), { big: "Buy 2 get 1", small: "Cable free" });
});

test("the coupon template passes our Meta checks and fills every field", () => {
    for (const k of ["COUPON", "COUPON_OFFERS"] as const) assert.deepEqual(checkBody(WA_TEMPLATE_DEFAULTS[k], k), []);
    assert.equal(builtInCategory("COUPON"), "MARKETING");
    assert.equal(builtInCategory("SALE"), "UTILITY");
    assert.doesNotMatch(toMetaBody(WA_TEMPLATE_DEFAULTS.COUPON.body), /\{[a-z]/i);
    assert.ok(!fieldsFor("SALE").some((f) => f.key === "code"));
});
