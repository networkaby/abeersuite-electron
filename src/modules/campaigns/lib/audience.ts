import { z } from "zod";

/**
 * A segment's rules (CampaignSegment.rulesJson). Every rule that is filled in
 * must hold (AND); an empty rule is ignored. Inside one rule, any listed value
 * matches (OR). Only active customers (Person.isActive) are ever in a segment.
 *
 * - bought: posted customer sales (counter, office SALE, online invoice) in the
 *   last `days` days (blank = ever), of any listed product (by SKU) or any
 *   product in a listed category. With neither listed: "bought anything".
 * - spent: total of posted customer sales (bill totals, returns not taken off),
 *   in the last `days` days (blank = ever), at least `min` and/or at most `max`
 *   rupees. `max` alone also takes in customers who never bought.
 * - customerGroupIds: the customer's group (Person.customerGroupId).
 * - pincodes: any saved delivery address with one of these pin codes.
 * - reach: has the app with notifications on / a phone (WhatsApp) / an email.
 *
 * Consent is not a rule: the sender drops people who said no on its channel.
 */
export const segmentRulesSchema = z.object({
    bought: z
        .object({
            days: z.number().int().min(1).max(3650).nullable().default(null),
            skus: z.array(z.string().trim().min(1)).max(200).default([]),
            categoryIds: z.array(z.number().int()).max(200).default([]),
        })
        .nullable()
        .default(null),
    spent: z
        .object({
            days: z.number().int().min(1).max(3650).nullable().default(null),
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

export type SegmentRules = z.infer<typeof segmentRulesSchema>;

export const segmentSchema = z.object({
    name: z.string().trim().min(1, "Give the segment a name").max(120),
    rules: segmentRulesSchema,
});

export type SegmentInput = z.infer<typeof segmentSchema>;

export const EMPTY_RULES: SegmentRules = segmentRulesSchema.parse({});

/** Reads a stored rulesJson; anything unreadable becomes "no rules" (= every active customer). */
export function parseRules(json: unknown): SegmentRules {
    const r = segmentRulesSchema.safeParse(json ?? {});
    return r.success ? r.data : EMPTY_RULES;
}

/** One line in plain words, for lists and the Broadcast picker. */
export function describeRules(r: SegmentRules, names?: { categories?: Map<number, string>; groups?: Map<number, string> }): string {
    const parts: string[] = [];
    const within = (d: number | null) => (d ? ` in last ${d} days` : "");
    if (r.bought) {
        const what = [
            ...r.bought.skus.map((s) => `SKU ${s}`),
            ...r.bought.categoryIds.map((id) => names?.categories?.get(id) ?? `category #${id}`),
        ];
        parts.push(`Bought ${what.length ? what.join(" / ") : "anything"}${within(r.bought.days)}`);
    }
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
