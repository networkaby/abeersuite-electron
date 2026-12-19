// The WhatsApp answer to "any discount?" — wording and word match only. Pure, so
// the tests cover it; sending lives in customerMessages.ts.

import { formatInrLoose } from "@/shared/lib/format/moneyInr";
import { WA_OFFER_REPLY_MAX_CHARS, WA_OFFER_TEXT_MAX_CHARS, WA_OFFER_WORDS } from "@/shared/lib/constants/whatsapp";
import { couponLastDay, couponUseAt } from "./couponShare";
import type { CustomerCoupon } from "./customerCoupons";

const WORDS = new RegExp(`\\b(?:${WA_OFFER_WORDS.join("|")})s?\\b`, "i");

/** Is the customer asking for an offer? Whole words only. A long text is a
 *  forwarded advert, not a question. */
export function isOfferRequest(text: string): boolean {
    return text.length <= WA_OFFER_TEXT_MAX_CHARS && WORDS.test(text);
}

type ReplyCoupon = Pick<CustomerCoupon, "code" | "auto" | "benefit" | "items" | "channels" | "minBill" | "endsAt" | "mine">;

function couponBlock(c: ReplyCoupon, n: number): string {
    const terms = [
        c.minBill ? `Minimum bill ${formatInrLoose(c.minBill)}` : "",
        c.endsAt ? `Till ${couponLastDay(c.endsAt)}` : "",
    ].filter(Boolean).join(" · ");
    return [
        `*${n}. ${c.benefit}*${c.mine ? " (just for you)" : ""}`,
        c.items,
        // The code stands alone — it is what the customer needs to find.
        c.code ? `🎟️ CODE: *${c.code}*` : "No code needed, applies by itself",
        c.code && c.auto ? "Also applies by itself" : "",
        terms,
        `Use at: ${couponUseAt(c.channels)}`,
    ].filter(Boolean).join("\n");
}

function howToUse(coupons: ReplyCoupon[]): string {
    return [
        coupons.some((c) => c.channels !== "SHOP") ? "*At our counter:* show this message before billing." : "",
        coupons.some((c) => c.channels !== "POS") ? "*On our website or app:* tap Apply at checkout." : "",
    ].filter(Boolean).join("\n");
}

/** The words under the picture: the coupons themselves are on it. */
export function buildOfferCaption(d: { greeting: string; coupons: ReplyCoupon[]; phone: string }): string {
    return `${d.greeting}\n\n${howToUse(d.coupons)}\n\nNeed help? Call us at ${d.phone}`;
}

/** The whole message in words, for when the picture cannot go and for our own
 *  chat copy: greeting, each coupon, then how to claim. Coupons that
 *  would pass WhatsApp's length limit are counted and left to the link. */
export function buildOfferReply(d: { greeting: string; coupons: ReplyCoupon[]; link: string; phone: string }): string {
    if (d.coupons.length === 0) {
        return `${d.greeting}\n\nOur team will reply here shortly and help you with the best price.`;
    }
    const tail = `${howToUse(d.coupons)}\n\nSee your coupons: ${d.link}\nNeed help? Call us at ${d.phone}`;
    const blocks: string[] = [];
    let size = d.greeting.length + tail.length + 60;
    for (const c of d.coupons) {
        const b = couponBlock(c, blocks.length + 1);
        if (size + b.length + 2 > WA_OFFER_REPLY_MAX_CHARS) break;
        blocks.push(b);
        size += b.length + 2;
    }
    const left = d.coupons.length - blocks.length;
    return [d.greeting, ...blocks, left > 0 ? `…and ${left} more.` : "", tail].filter(Boolean).join("\n\n");
}
