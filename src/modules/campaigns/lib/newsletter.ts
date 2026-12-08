import { z } from "zod";
import { EMAIL_BODY_MAX, EMAIL_SUBJECT_MAX } from "@/shared/lib/email/emailTemplates";
import { NEWSLETTER_MAX_PRODUCTS } from "@/shared/lib/constants/campaigns";

/**
 * Newsletter — an email to many customers (owner, 2026-12-08: kept apart from
 * Broadcast). A Campaign row with channel EMAIL: `title` = subject, `body` =
 * the text, `url` = an optional button link, `productIds` = shop products shown
 * as cards, `audienceId` = a saved audience (null = every customer with an
 * email). Status DRAFT → SCHEDULED → SENDING → SENT: it stays SENDING across
 * days while the daily cap holds the rest back. Every mail is kept on Message
 * (channel EMAIL, billKind NEWSLETTER, billRefId = campaign id) — that is also
 * how a later run knows who already has it.
 */

/** Message.billKind of a newsletter email; billRefId = campaign id. */
export const NEWSLETTER_REF = "NEWSLETTER";

export const newsletterSchema = z.object({
    name: z.string().trim().min(1, "Give the newsletter a name").max(120),
    subject: z.string().trim().min(1, "Write a subject").max(EMAIL_SUBJECT_MAX),
    body: z.string().trim().min(1, "Write the newsletter").max(EMAIL_BODY_MAX),
    /** Optional button link — a page on the shop ("/shop") or a full https link. */
    url: z
        .string()
        .trim()
        .max(500)
        .refine((u) => u === "" || u.startsWith("/") || /^https:\/\//.test(u), "A link starts with / or https://")
        .transform((u) => u || null),
    productIds: z.array(z.number().int().positive()).max(NEWSLETTER_MAX_PRODUCTS, `At most ${NEWSLETTER_MAX_PRODUCTS} products`),
    /** A saved audience (Campaigns → Audiences); null = every customer with an email. */
    audienceId: z.number().int().positive().nullable(),
});
export type NewsletterInput = z.input<typeof newsletterSchema>;

/** The form's fields → Campaign columns (subject is `title`). */
export function newsletterData(d: z.output<typeof newsletterSchema>) {
    return {
        name: d.name,
        title: d.subject,
        body: d.body,
        url: d.url,
        productIds: d.productIds,
        audienceId: d.audienceId,
        audience: d.audienceId ? "AUDIENCE" : "ALL_EMAIL",
    };
}

/** Who a newsletter would reach right now. */
export type NewsletterCount = {
    /** Customers in the audience with an email. */
    customers: number;
    /** Left out: unsubscribed. */
    optedOut: number;
    /** Will get it. */
    reach: number;
    /** Emails a day the cap allows — more than this waits for the next day. */
    dailyCap: number;
};

export type NewsletterStats = { sent: number; failed: number; left: number };

export type NewsletterRow = {
    id: number;
    name: string;
    title: string;
    body: string;
    url: string | null;
    productIds: number[];
    audienceId: number | null;
    status: string;
    sentAt: string | null;
    scheduledAt: string | null;
    createdAt: string;
    createdBy: { name: string } | null;
    stats?: NewsletterStats | null;
};

export const NEWSLETTER_SELECT = {
    id: true,
    name: true,
    title: true,
    body: true,
    url: true,
    productIds: true,
    audienceId: true,
    status: true,
    sentAt: true,
    scheduledAt: true,
    createdAt: true,
    createdBy: { select: { name: true } },
} as const;

/** The words the customer's name fills in. */
export const NEWSLETTER_NAME_FIELD = "{customer}";

/** A fresh newsletter's starting words. */
export const NEWSLETTER_DEFAULT_BODY = `Dear ${NEWSLETTER_NAME_FIELD},\n\nWrite your news here.\n\nThank you,\n{shop}`;
