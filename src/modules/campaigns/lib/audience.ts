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
 */
const days = z.number().int().min(1).max(3650).nullable().default(null);

export const audienceRulesSchema = z.object({
    segments: z.array(z.string().min(1)).max(50).default([]),
    bought: z
        .object({
            days,
            skus: z.array(z.string().trim().min(1)).max(200).default([]),
            categoryIds: z.array(z.number().int()).max(200).default([]),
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
            phone: z.boolean().default(false),
            email: z.boolean().default(false),
        })
        .default({ push: false, phone: false, email: false }),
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
    names?: { categories?: Map<number, string>; groups?: Map<number, string>; segments?: Map<string, string> },
): string {
    const parts: string[] = [];
    const within = (d: number | null) => (d ? ` in last ${d} days` : "");
    if (r.segments.length) parts.push(r.segments.map((k) => names?.segments?.get(k) ?? k).join(" + "));
    if (r.bought) {
        const what = [
            ...r.bought.skus.map((s) => `SKU ${s}`),
            ...r.bought.categoryIds.map((id) => names?.categories?.get(id) ?? `category #${id}`),
        ];
        parts.push(`Bought ${what.length ? what.join(" / ") : "anything"}${within(r.bought.days)}`);
    }
    if (r.notBought) parts.push(r.notBought.days ? `Nothing bought in last ${r.notBought.days} days` : "Never bought");
    if (r.spent && (r.spent.min != null || r.spent.max != null)) {
        const lo = r.spent.min != null ? `₹${r.spent.min}` : null;
        const hi = r.spent.max != null ? `₹${r.spent.max}` : null;
        parts.push(`Spent ${lo && hi ? `${lo}–${hi}` : lo ? `${lo}+` : `up to ${hi}`}${within(r.spent.days)}`);
    }
    if (r.customerGroupIds.length) parts.push(`Group: ${r.customerGroupIds.map((id) => names?.groups?.get(id) ?? `#${id}`).join(" / ")}`);
    if (r.pincodes.length) parts.push(`Pin ${r.pincodes.join(" / ")}`);
    const reach = [r.reach.push && "app notifications on", r.reach.phone && "phone", r.reach.email && "email"].filter(Boolean);
    if (reach.length) parts.push(`Has ${reach.join(" + ")}`);
    return parts.length ? parts.join(" · ") : "Every active customer";
}
