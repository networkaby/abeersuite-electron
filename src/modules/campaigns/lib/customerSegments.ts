import {
    SEGMENT_ACTIVE_DAYS,
    SEGMENT_LOST_DAYS,
    SEGMENT_SPEND_REGULAR_RUPEES,
    SEGMENT_SPEND_TOP_RUPEES,
} from "@/shared/lib/constants/campaigns";
import { EMPTY_RULES, type AudienceRules } from "./audience";

/**
 * Customer segments: fixed, automatic groups every customer falls into from
 * their own data. Never stored per customer — each is a set of audience rules,
 * worked out when asked, so it is never stale. Cut-offs: constants/campaigns.ts.
 * Keys are stable (saved audiences keep them in `segments`); labels may change.
 * Customer groups add one segment each at run time: key `group:<id>`.
 */
export type SegmentFamily = "Spend" | "Recency" | "Reach" | "Customer group";
export type CustomerSegment = { key: string; family: SegmentFamily; label: string; hint: string; rules: AudienceRules };

const rules = (r: Partial<AudienceRules>): AudienceRules => ({ ...EMPTY_RULES, ...r });
const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

export const FIXED_SEGMENTS: CustomerSegment[] = [
    {
        key: "spend:top",
        family: "Spend",
        label: "Top spenders",
        hint: `Spent ${inr(SEGMENT_SPEND_TOP_RUPEES)} or more, ever`,
        rules: rules({ spent: { days: null, min: SEGMENT_SPEND_TOP_RUPEES, max: null } }),
    },
    {
        key: "spend:regular",
        family: "Spend",
        label: "Regular spenders",
        hint: `Spent ${inr(SEGMENT_SPEND_REGULAR_RUPEES)} to under ${inr(SEGMENT_SPEND_TOP_RUPEES)}, ever`,
        rules: rules({ spent: { days: null, min: SEGMENT_SPEND_REGULAR_RUPEES, max: SEGMENT_SPEND_TOP_RUPEES - 0.01 } }),
    },
    {
        key: "spend:low",
        family: "Spend",
        label: "Low spenders",
        hint: `Bought, but under ${inr(SEGMENT_SPEND_REGULAR_RUPEES)} in all`,
        rules: rules({ bought: { days: null, skus: [], categoryIds: [] }, spent: { days: null, min: null, max: SEGMENT_SPEND_REGULAR_RUPEES - 0.01 } }),
    },
    {
        key: "recency:active",
        family: "Recency",
        label: "Active",
        hint: `Bought in the last ${SEGMENT_ACTIVE_DAYS} days`,
        rules: rules({ bought: { days: SEGMENT_ACTIVE_DAYS, skus: [], categoryIds: [] } }),
    },
    {
        key: "recency:slipping",
        family: "Recency",
        label: "Slipping away",
        hint: `Last bought ${SEGMENT_ACTIVE_DAYS}–${SEGMENT_LOST_DAYS} days ago`,
        rules: rules({ bought: { days: SEGMENT_LOST_DAYS, skus: [], categoryIds: [] }, notBought: { days: SEGMENT_ACTIVE_DAYS } }),
    },
    {
        key: "recency:lost",
        family: "Recency",
        label: "Lost",
        hint: `Bought before, nothing in the last ${SEGMENT_LOST_DAYS} days`,
        rules: rules({ bought: { days: null, skus: [], categoryIds: [] }, notBought: { days: SEGMENT_LOST_DAYS } }),
    },
    {
        key: "recency:never",
        family: "Recency",
        label: "Never bought",
        hint: "A contact with no posted sale",
        rules: rules({ notBought: { days: null } }),
    },
    { key: "reach:push", family: "Reach", label: "App users", hint: "App installed, notifications on", rules: rules({ reach: { push: true, phone: false, email: false } }) },
    { key: "reach:phone", family: "Reach", label: "Has phone", hint: "WhatsApp / SMS possible", rules: rules({ reach: { push: false, phone: true, email: false } }) },
    { key: "reach:email", family: "Reach", label: "Has email", hint: "Email newsletter possible", rules: rules({ reach: { push: false, phone: false, email: true } }) },
];

/** Every segment: the fixed ones plus one per active customer group. */
export function allSegments(groups: { id: number; name: string }[]): CustomerSegment[] {
    return [
        ...FIXED_SEGMENTS,
        ...groups.map((g) => ({
            key: `group:${g.id}`,
            family: "Customer group" as const,
            label: g.name,
            hint: "Customer group on the contact",
            rules: rules({ customerGroupIds: [g.id] }),
        })),
    ];
}

/** The rules behind one segment key, or null for an unknown key. */
export function segmentRules(key: string): AudienceRules | null {
    const fixed = FIXED_SEGMENTS.find((s) => s.key === key);
    if (fixed) return fixed.rules;
    const g = /^group:(\d+)$/.exec(key);
    return g ? rules({ customerGroupIds: [Number(g[1])] }) : null;
}
