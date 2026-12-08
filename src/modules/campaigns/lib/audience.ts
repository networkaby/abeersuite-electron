import { z } from "zod";

/**
 * Two words, kept apart (owner, 2026-12-08):
 * - **Segment** — a group every customer falls into by their own data. The
 *   automatic ones (spend level, recency, reach, customer group) are in
 *   customerSegments.ts; staff add their own with the same filter screen
 *   (CustomerFilter kind SEGMENT, key `saved:<id>`).
 * - **Audience** — what staff build when they need to send something: pick
 *   segments and add filters. Saved (Audience table) and counted live; Broadcast
 *   picks one. Consent is applied by the sender per channel, not here.
 *
 * An audience's rules (Audience.rulesJson). Every rule that is filled in must
 * hold (AND); inside one rule, any listed value matches (OR) — except
 * `segments`, where the customer must be in every picked segment. Only active
 * customers (Person.isActive) are ever counted.
 *
 * - segments: segment keys — built-in (customerSegments.ts) or `saved:<id>` — all must hold.
 * - bought: posted customer sales (counter, office SALE, online invoice) in the
 *   last `days` days (blank = ever), of any listed product (by SKU) or any
 *   product in a listed category. With neither listed: "bought anything".
 * - notBought: bought nothing in the last `days` days (blank = never bought).
 * - spent: total of posted customer sales (bill totals, returns not taken off),
 *   in the last `days` days (blank = ever), at least `min` and/or at most `max`
 *   rupees. `max` alone also takes in customers who never bought.
 * - customerGroupIds: the customer's group (Person.customerGroupId).
 * - pincodes: any saved delivery address with one of these pin codes.
 * - reach: has the app with notifications on / a phone (WhatsApp) / an email.
 *
 * Profile (CRM): lifecycle stage, tags (any), owner seat, "No discount" flag,
 * business (GSTIN) or individual, works at a company, added in N days, missing
 * phone / email / address.
 * Buying: bought via channel / brand (inside `bought`), bill count, first
 * purchase in N days, warranty ending in N days, amount due ≥ ₹, loyalty points
 * ≥, used a coupon, owns a gift card, items waiting in the shop cart.
 * Service (tickets): repair (open / in N days), CRM deal (open / won / lost),
 * help-desk request (outcome), has a device with us, open follow-up.
 * Talking: WhatsApp in / out in N days, open chat, called us, app / website
 * account, tapped a push notification. Messages and calls are kept by phone,
 * matched to customers by the 10-digit phone key.
 * Mentioned: any of these words in their chats, call notes, tickets and
 * timeline notes, devices, staff comments or products bought — fuzzy spelling
 * (audienceMentions.ts).
 */
const days = z.number().int().min(1).max(3650).nullable().default(null);

export const LIFECYCLE_STAGES = ["LEAD", "PROSPECT", "CUSTOMER", "INACTIVE"] as const;
export const HELP_OUTCOMES = ["NOT_FEASIBLE", "CUSTOMER_DECLINED", "RESOLVED_INFO", "CONVERTED_TO_SERVICE", "CONVERTED_TO_SALE"] as const;
export const HELP_OUTCOME_LABELS: Record<(typeof HELP_OUTCOMES)[number], string> = {
    NOT_FEASIBLE: "Not feasible",
    CUSTOMER_DECLINED: "Customer declined",
    RESOLVED_INFO: "Info given",
    CONVERTED_TO_SERVICE: "Became a repair",
    CONVERTED_TO_SALE: "Became a sale",
};
/** Where the "Mentioned" filter looks. Empty = everywhere. */
export const MENTION_PLACES = ["CHAT", "CALLS", "TICKETS", "DEVICES", "NOTES", "BOUGHT"] as const;
export const MENTION_PLACE_LABELS: Record<(typeof MENTION_PLACES)[number], string> = {
    CHAT: "WhatsApp / app chat",
    CALLS: "Call notes",
    TICKETS: "Tickets & timeline notes",
    DEVICES: "Devices",
    NOTES: "Staff comments",
    BOUGHT: "Products bought",
};
export const CHANNEL_LABELS = { POS: "Counter", SALE: "Office", ONLINE_INVOICE: "Online" } as const;

export const audienceRulesSchema = z.object({
    segments: z.array(z.string().min(1)).max(50).default([]),
    bought: z
        .object({
            days,
            skus: z.array(z.string().trim().min(1)).max(200).default([]),
            categoryIds: z.array(z.number().int()).max(200).default([]),
            brandIds: z.array(z.number().int()).max(200).default([]),
            /** Voucher types: POS (counter), SALE (office), ONLINE_INVOICE (online). Empty = all. */
            channels: z.array(z.enum(["POS", "SALE", "ONLINE_INVOICE"])).default([]),
        })
        .nullable()
        .default(null),
    notBought: z.object({ days }).nullable().default(null),
    spent: z
        .object({
            days,
            min: z.number().min(0).nullable().default(null),
            max: z.number().min(0).nullable().default(null),
        })
        .nullable()
        .default(null),
    customerGroupIds: z.array(z.number().int()).max(200).default([]),
    pincodes: z.array(z.string().trim().regex(/^\d{6}$/, "Pin code is 6 digits")).max(200).default([]),
    reach: z
        .object({
            push: z.boolean().default(false),
            /** Notifications on in the Android app (an fcm: address). */
            pushApp: z.boolean().default(false),
            /** Notifications on in a browser (web push). */
            pushWeb: z.boolean().default(false),
            phone: z.boolean().default(false),
            email: z.boolean().default(false),
        })
        .default({ push: false, pushApp: false, pushWeb: false, phone: false, email: false }),

    // ── Profile (CRM) ──
    lifecycle: z.array(z.enum(LIFECYCLE_STAGES)).default([]),
    tags: z.array(z.string().trim().min(1)).max(50).default([]),
    ownerPositionIds: z.array(z.string().min(1)).max(50).default([]),
    noDiscount: z.boolean().default(false),
    partyType: z.enum(["BUSINESS", "INDIVIDUAL"]).nullable().default(null),
    atCompany: z.boolean().default(false),
    addedDays: days,
    missing: z
        .object({ phone: z.boolean().default(false), email: z.boolean().default(false), address: z.boolean().default(false) })
        .default({ phone: false, email: false, address: false }),

    // ── Buying ──
    bills: z
        .object({ days, min: z.number().int().min(0).nullable().default(null), max: z.number().int().min(0).nullable().default(null) })
        .nullable()
        .default(null),
    firstBoughtDays: days,
    warrantyEndsDays: days,
    dueMin: z.number().min(0).nullable().default(null),
    pointsMin: z.number().int().min(0).nullable().default(null),
    coupon: z.object({ days }).nullable().default(null),
    giftCard: z.boolean().default(false),
    cartWaiting: z.boolean().default(false),

    // ── Service (tickets) ──
    repair: z.object({ open: z.boolean().default(false), days }).nullable().default(null),
    deal: z.object({ state: z.enum(["ANY", "OPEN", "WON", "LOST"]).default("ANY"), days }).nullable().default(null),
    help: z.object({ outcomes: z.array(z.enum(HELP_OUTCOMES)).default([]), days }).nullable().default(null),
    hasDevice: z.boolean().default(false),
    followUp: z.boolean().default(false),

    // ── Talking to us ──
    whatsapp: z.object({ direction: z.enum(["ANY", "IN", "OUT"]).default("ANY"), days }).nullable().default(null),
    openChat: z.boolean().default(false),
    called: z.object({ days }).nullable().default(null),
    appAccount: z.boolean().default(false),
    pushTapped: z.object({ days }).nullable().default(null),

    // ── Mentioned: words anywhere we hold text about them, fuzzy spelling ──
    mentioned: z
        .object({
            words: z.array(z.string().trim().toLowerCase().min(2).max(40)).min(1).max(10),
            places: z.array(z.enum(MENTION_PLACES)).default([]),
            strictness: z.enum(["STRICT", "NORMAL", "LOOSE"]).default("NORMAL"),
            days,
        })
        .nullable()
        .default(null),
});

export type AudienceRules = z.infer<typeof audienceRulesSchema>;

/** SEGMENT = a named group on the Segments tab; AUDIENCE = what Broadcast sends to. */
export const FILTER_KINDS = ["SEGMENT", "AUDIENCE"] as const;
export type FilterKind = (typeof FILTER_KINDS)[number];

export const audienceSchema = z.object({
    kind: z.enum(FILTER_KINDS).default("AUDIENCE"),
    name: z.string().trim().min(1, "Give it a name").max(120),
    rules: audienceRulesSchema,
});

export type AudienceInput = z.infer<typeof audienceSchema>;

export const EMPTY_RULES: AudienceRules = audienceRulesSchema.parse({});

/** Reads a stored rulesJson; anything unreadable becomes "no rules" (= every active customer). */
export function parseRules(json: unknown): AudienceRules {
    const r = audienceRulesSchema.safeParse(json ?? {});
    return r.success ? r.data : EMPTY_RULES;
}

/** One line in plain words, for lists and the Broadcast picker. */
export function describeRules(
    r: AudienceRules,
    names?: {
        categories?: Map<number, string>;
        groups?: Map<number, string>;
        segments?: Map<string, string>;
        brands?: Map<number, string>;
        positions?: Map<string, string>;
    },
): string {
    const parts: string[] = [];
    const within = (d: number | null) => (d ? ` in last ${d} days` : "");
    if (r.segments.length) parts.push(r.segments.map((k) => names?.segments?.get(k) ?? k).join(" + "));
    if (r.bought) {
        const what = [
            ...r.bought.skus.map((s) => `SKU ${s}`),
            ...r.bought.categoryIds.map((id) => names?.categories?.get(id) ?? `category #${id}`),
            ...r.bought.brandIds.map((id) => names?.brands?.get(id) ?? `brand #${id}`),
        ];
        const via = r.bought.channels.length ? ` (${r.bought.channels.map((c) => CHANNEL_LABELS[c]).join(" / ")})` : "";
        parts.push(`Bought ${what.length ? what.join(" / ") : "anything"}${via}${within(r.bought.days)}`);
    }
    if (r.notBought) parts.push(r.notBought.days ? `Nothing bought in last ${r.notBought.days} days` : "Never bought");
    if (r.spent && (r.spent.min != null || r.spent.max != null)) {
        const lo = r.spent.min != null ? `₹${r.spent.min}` : null;
        const hi = r.spent.max != null ? `₹${r.spent.max}` : null;
        parts.push(`Spent ${lo && hi ? `${lo}–${hi}` : lo ? `${lo}+` : `up to ${hi}`}${within(r.spent.days)}`);
    }
    if (r.customerGroupIds.length) parts.push(`Group: ${r.customerGroupIds.map((id) => names?.groups?.get(id) ?? `#${id}`).join(" / ")}`);
    if (r.pincodes.length) parts.push(`Pin ${r.pincodes.join(" / ")}`);
    const reach = [r.reach.push && "notifications on (app or browser)", r.reach.pushApp && "app notifications", r.reach.pushWeb && "browser notifications", r.reach.phone && "phone", r.reach.email && "email"].filter(Boolean);
    if (reach.length) parts.push(`Has ${reach.join(" + ")}`);

    if (r.lifecycle.length) parts.push(`Stage ${r.lifecycle.map((x) => x.toLowerCase()).join(" / ")}`);
    if (r.tags.length) parts.push(`Tag ${r.tags.join(" / ")}`);
    if (r.ownerPositionIds.length) parts.push(`Owner ${r.ownerPositionIds.map((id) => names?.positions?.get(id) ?? id).join(" / ")}`);
    if (r.noDiscount) parts.push("No-discount flag");
    if (r.partyType) parts.push(r.partyType === "BUSINESS" ? "Business (GSTIN)" : "Individual");
    if (r.atCompany) parts.push("Works at a company");
    if (r.addedDays) parts.push(`Added in last ${r.addedDays} days`);
    const missing = [r.missing.phone && "phone", r.missing.email && "email", r.missing.address && "address"].filter(Boolean);
    if (missing.length) parts.push(`No ${missing.join(" / ")}`);

    if (r.bills && (r.bills.min != null || r.bills.max != null)) {
        const { min, max } = r.bills;
        parts.push(`${min != null && max != null ? `${min}–${max}` : min != null ? `${min}+` : `up to ${max}`} bills${within(r.bills.days)}`);
    }
    if (r.firstBoughtDays) parts.push(`First bought in last ${r.firstBoughtDays} days`);
    if (r.warrantyEndsDays) parts.push(`Warranty ends in ${r.warrantyEndsDays} days`);
    if (r.dueMin != null) parts.push(`Due ₹${r.dueMin}+`);
    if (r.pointsMin != null) parts.push(`${r.pointsMin}+ points`);
    if (r.coupon) parts.push(`Used a coupon${within(r.coupon.days)}`);
    if (r.giftCard) parts.push("Owns a gift card");
    if (r.cartWaiting) parts.push("Items in shop cart");

    if (r.repair) parts.push(`${r.repair.open ? "Open repair" : "Repair"}${within(r.repair.days)}`);
    if (r.deal) parts.push(`${r.deal.state === "ANY" ? "" : `${r.deal.state.toLowerCase()} `}deal${within(r.deal.days)}`);
    if (r.help) parts.push(`Help request${r.help.outcomes.length ? ` (${r.help.outcomes.map((o) => HELP_OUTCOME_LABELS[o]).join(" / ")})` : ""}${within(r.help.days)}`);
    if (r.hasDevice) parts.push("Device with us");
    if (r.followUp) parts.push("Open follow-up");

    if (r.whatsapp) parts.push(`WhatsApp ${r.whatsapp.direction === "IN" ? "from them" : r.whatsapp.direction === "OUT" ? "from us" : "chat"}${within(r.whatsapp.days)}`);
    if (r.openChat) parts.push("Open WhatsApp chat");
    if (r.called) parts.push(`Called${within(r.called.days)}`);
    if (r.appAccount) parts.push("App / website account");
    if (r.pushTapped) parts.push(`Tapped a notification${within(r.pushTapped.days)}`);
    if (r.mentioned) parts.push(`Mentioned "${r.mentioned.words.join('" / "')}"${within(r.mentioned.days)}`);
    return parts.length ? parts.join(" · ") : "Every active customer";
}
