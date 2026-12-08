import {
    SEGMENT_ACTIVE_DAYS,
    SEGMENT_FREQUENT_BILLS,
    SEGMENT_NEW_DAYS,
    SEGMENT_REPEAT_BILLS,
    SEGMENT_WARRANTY_DAYS,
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
export type SegmentFamily = "Spend" | "Recency" | "Loyalty" | "Service" | "Profile" | "Reach" | "Customer group";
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
        rules: rules({ bought: { days: null, skus: [], categoryIds: [], brandIds: [], channels: [] }, spent: { days: null, min: null, max: SEGMENT_SPEND_REGULAR_RUPEES - 0.01 } }),
    },
    {
        key: "recency:active",
        family: "Recency",
        label: "Active",
        hint: `Bought in the last ${SEGMENT_ACTIVE_DAYS} days`,
        rules: rules({ bought: { days: SEGMENT_ACTIVE_DAYS, skus: [], categoryIds: [], brandIds: [], channels: [] } }),
    },
    {
        key: "recency:slipping",
        family: "Recency",
        label: "Slipping away",
        hint: `Last bought ${SEGMENT_ACTIVE_DAYS}–${SEGMENT_LOST_DAYS} days ago`,
        rules: rules({ bought: { days: SEGMENT_LOST_DAYS, skus: [], categoryIds: [], brandIds: [], channels: [] }, notBought: { days: SEGMENT_ACTIVE_DAYS } }),
    },
    {
        key: "recency:lost",
        family: "Recency",
        label: "Lost",
        hint: `Bought before, nothing in the last ${SEGMENT_LOST_DAYS} days`,
        rules: rules({ bought: { days: null, skus: [], categoryIds: [], brandIds: [], channels: [] }, notBought: { days: SEGMENT_LOST_DAYS } }),
    },
    {
        key: "recency:never",
        family: "Recency",
        label: "Never bought",
        hint: "A contact with no posted sale",
        rules: rules({ notBought: { days: null } }),
    },
    {
        key: "loyalty:new",
        family: "Loyalty",
        label: "New customers",
        hint: `First purchase in the last ${SEGMENT_NEW_DAYS} days`,
        rules: rules({ firstBoughtDays: SEGMENT_NEW_DAYS }),
    },
    { key: "loyalty:once", family: "Loyalty", label: "One-time buyers", hint: "Exactly one bill, ever", rules: rules({ bills: { days: null, min: 1, max: 1 } }) },
    {
        key: "loyalty:repeat",
        family: "Loyalty",
        label: "Repeat buyers",
        hint: `${SEGMENT_REPEAT_BILLS} or more bills, ever`,
        rules: rules({ bills: { days: null, min: SEGMENT_REPEAT_BILLS, max: null } }),
    },
    {
        key: "loyalty:frequent",
        family: "Loyalty",
        label: "Frequent buyers",
        hint: `${SEGMENT_FREQUENT_BILLS} or more bills, ever`,
        rules: rules({ bills: { days: null, min: SEGMENT_FREQUENT_BILLS, max: null } }),
    },
    { key: "loyalty:due", family: "Loyalty", label: "Has amount due", hint: "Money to collect on their ledger", rules: rules({ dueMin: 0 }) },
    {
        key: "service:warranty",
        family: "Service",
        label: "Warranty ending",
        hint: `A bought item's warranty ends in ${SEGMENT_WARRANTY_DAYS} days`,
        rules: rules({ warrantyEndsDays: SEGMENT_WARRANTY_DAYS }),
    },
    { key: "service:repair-open", family: "Service", label: "Repair in shop", hint: "An open repair ticket", rules: rules({ repair: { open: true, days: null } }) },
    { key: "service:device", family: "Service", label: "Device owners", hint: "A device registered with us", rules: rules({ hasDevice: true }) },
    { key: "service:deal-open", family: "Service", label: "Open deal", hint: "A CRM deal not closed yet", rules: rules({ deal: { state: "OPEN", days: null } }) },
    { key: "profile:business", family: "Profile", label: "Business", hint: "Has a GSTIN", rules: rules({ partyType: "BUSINESS" }) },
    { key: "profile:app", family: "Profile", label: "App / website account", hint: "Signed up on the shop app or website", rules: rules({ appAccount: true }) },
    {
        key: "profile:no-phone",
        family: "Profile",
        label: "No phone",
        hint: "Data gap — add a number",
        rules: rules({ missing: { phone: true, email: false, address: false } }),
    },
    {
        key: "profile:no-address",
        family: "Profile",
        label: "No address",
        hint: "Data gap — no saved address",
        rules: rules({ missing: { phone: false, email: false, address: true } }),
    },
    { key: "reach:push", family: "Reach", label: "Notifications on", hint: "App or website (browser), notifications on", rules: rules({ reach: { ...EMPTY_RULES.reach, push: true } }) },
    { key: "reach:push-app", family: "Reach", label: "App notifications", hint: "Android app installed, notifications on", rules: rules({ reach: { ...EMPTY_RULES.reach, pushApp: true } }) },
    { key: "reach:push-web", family: "Reach", label: "Browser notifications", hint: "Website in a browser, notifications on", rules: rules({ reach: { ...EMPTY_RULES.reach, pushWeb: true } }) },
    { key: "reach:phone", family: "Reach", label: "Has phone", hint: "WhatsApp / SMS possible", rules: rules({ reach: { ...EMPTY_RULES.reach, phone: true } }) },
    { key: "reach:email", family: "Reach", label: "Has email", hint: "Email newsletter possible", rules: rules({ reach: { ...EMPTY_RULES.reach, email: true } }) },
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
