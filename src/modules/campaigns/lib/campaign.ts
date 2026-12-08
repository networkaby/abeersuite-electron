import { z } from "zod";

/**
 * Campaigns — one message to many customers (prisma/schema/campaigns.prisma).
 * Phase 1 writes and saves them; sending (push, then WhatsApp) comes next.
 * Shared by the API routes and the editor so both read the same rules.
 */

/** Channels a Campaign row is sent on. This page (App Notifications) is push
 *  only; WhatsApp offers get their own page because every one needs a
 *  Meta-approved marketing template (owner, 2026-12-08), email is Newsletter. */
export const CAMPAIGN_CHANNELS = [{ value: "PUSH", label: "App notification" }] as const;

export const CAMPAIGN_AUDIENCES = [{ value: "ALL_PUSH", label: "Customers with notifications on, except those who switched app offers off" }] as const;

/**
 * Ready-made formats to start a broadcast from (owner, 2026-12-08: "give some
 * format/template"). Picking one fills the fields; staff edit freely. [..]
 * marks what to change. Kept within CAMPAIGN_TITLE_MAX / CAMPAIGN_BODY_MAX.
 */
export const CAMPAIGN_FORMATS: { key: string; label: string; name: string; title: string; body: string; url: string; wantsCoupon?: boolean }[] = [
    {
        key: "offer",
        label: "Offer with coupon",
        name: "Offer — [month]",
        title: "[Offer] at Network Service",
        body: "Get [10% off] on [product / category] till [date]. Show the code at the counter or use it in the app.",
        url: "/shop",
        wantsCoupon: true,
    },
    {
        key: "new-stock",
        label: "New stock arrived",
        name: "New stock — [product]",
        title: "New in store: [product]",
        body: "[Product] has just arrived. Limited stock. Tap to see the price and order, or visit us at the shop.",
        url: "/shop",
    },
    {
        key: "closed",
        label: "Shop closed / holiday",
        name: "Closed — [date]",
        title: "Shop closed on [date]",
        body: "Our shop will stay closed on [date] for [reason]. We open again on [date]. Online orders are taken as usual.",
        url: "",
    },
    {
        key: "festival",
        label: "Festival greeting",
        name: "[Festival] greeting",
        title: "Happy [festival] from Network Service!",
        body: "Wishing you and your family a happy [festival]. Thank you for shopping with us.",
        url: "",
    },
    {
        key: "event",
        label: "Service camp / event",
        name: "[Event] — [date]",
        title: "[Free service camp] on [date]",
        body: "Bring your [printer / laptop] for a free check-up at [place] on [date], [time]. No booking needed.",
        url: "",
    },
];

/** DRAFT and READY are set by staff; SCHEDULED by Schedule; SENT only by the send step. */
export const CAMPAIGN_STATUSES = [
    { value: "DRAFT", label: "Draft" },
    { value: "READY", label: "Ready" },
    { value: "SCHEDULED", label: "Scheduled" },
    { value: "SENT", label: "Sent" },
] as const;

/** A notification shows about this much before Android cuts it. */
export const CAMPAIGN_TITLE_MAX = 65;
export const CAMPAIGN_BODY_MAX = 240;

export const campaignSchema = z.object({
    name: z.string().trim().min(1, "Give the campaign a name").max(120),
    // WhatsApp shows in the editor but cannot be chosen until it is wired.
    channel: z.enum(["PUSH"]),
    title: z.string().trim().min(1, "Write the notification title").max(CAMPAIGN_TITLE_MAX),
    body: z.string().trim().min(1, "Write the message").max(CAMPAIGN_BODY_MAX),
    // A page on the shop site the tap opens — a path, never another site.
    url: z
        .string()
        .trim()
        .max(300)
        .refine((v) => v === "" || (v.startsWith("/") && !v.startsWith("//")), "Use a shop page path, like /shop")
        .transform((v) => v || null),
    couponId: z.number().int().positive().nullable(),
    audience: z.enum(["ALL_PUSH"]),
    /** A saved audience (Campaigns → Audiences): only its customers with notifications on. Null = everyone. */
    audienceId: z.number().int().positive().nullable().default(null),
    status: z.enum(["DRAFT", "READY"]),
});

export type CampaignInput = z.infer<typeof campaignSchema>;

/** The notification text: the coupon code goes on its own line unless the message already says it. */
export function campaignBody(body: string, couponCode: string | null): string {
    if (!couponCode || body.toUpperCase().includes(couponCode.toUpperCase())) return body;
    return `${body}\nCode: ${couponCode}`;
}

export const CAMPAIGN_SELECT = {
    id: true,
    name: true,
    channel: true,
    title: true,
    body: true,
    url: true,
    couponId: true,
    coupon: { select: { id: true, code: true, name: true } },
    audience: true,
    audienceId: true,
    status: true,
    sentAt: true,
    scheduledAt: true,
    createdAt: true,
    updatedAt: true,
    createdBy: { select: { name: true } },
} as const;

export type CampaignRow = {
    id: number;
    name: string;
    channel: string;
    title: string;
    body: string;
    url: string | null;
    couponId: number | null;
    coupon: { id: number; code: string | null; name: string } | null;
    audience: string;
    audienceId: number | null;
    status: string;
    sentAt: string | null;
    scheduledAt: string | null;
    createdAt: string;
    updatedAt: string;
    createdBy: { name: string } | null;
    /** Sent campaigns only: customers messaged, reached, shown on the phone, tapped. */
    stats?: { customers: number; reached: number; shown: number; tapped: number } | null;
};

/**
 * The 30-minute communications job rings from 08:00 to 20:00 IST only, so a
 * scheduled time must fall in that span (inclusive) and lie in the future — a
 * later time would sit unsent until next morning's first run.
 */
export const SCHEDULE_FIRST_HOUR = 8;
export const SCHEDULE_LAST_HOUR = 20;

/** Why this time cannot be used, or null when it can. */
export function scheduleTimeError(at: Date, now = new Date()): string | null {
    if (Number.isNaN(at.getTime())) return "Pick a date and time";
    if (at.getTime() <= now.getTime()) return "Pick a time in the future";
    const [h, m] = at.toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false }).split(":").map(Number);
    const mins = h * 60 + m;
    if (mins < SCHEDULE_FIRST_HOUR * 60 || mins > SCHEDULE_LAST_HOUR * 60) return "Pick a time between 8:00 am and 8:00 pm";
    return null;
}

export const campaignScheduleSchema = z.object({
    /** ISO time to send at; null takes the campaign off the schedule (back to Ready). */
    at: z.string().datetime({ offset: true }).nullable(),
});

/** ISO → the "YYYY-MM-DDTHH:mm" a datetime-local box shows, in this PC's time. */
export const toLocalInput = (iso: string | null) => {
    if (!iso) return "";
    const d = new Date(iso);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
