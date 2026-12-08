import { z } from "zod";

/**
 * WhatsApp Broadcast — an offer to many customers on WhatsApp (owner,
 * 2026-12-08). A Campaign row with channel WHATSAPP; shared by the API and the
 * page. Meta allows a first message only with an approved template, and an
 * offer must be a MARKETING template (paid per message). A customer who wrote
 * to us in the last 24 hours gets the same words as plain text, free.
 */

/** Billing tag a WhatsApp Broadcast message carries on Message.billKind; billRefId = campaign id. */
export const WA_BROADCAST_REF = "CAMPAIGN";

export const waBroadcastSchema = z.object({
    name: z.string().trim().min(1, "Give the broadcast a name").max(120),
    /** A custom WhatsAppTemplate kind, MARKETING and approved — checked by the API. */
    waTemplateKind: z.string().regex(/^CUSTOM_\w+$/, "Pick a template"),
    /** A saved audience (Campaigns → Audiences); null = every customer with a phone. */
    audienceId: z.number().int().positive().nullable(),
    /** Leave out customers who get app notifications — send those on the app, free. */
    skipAppUsers: z.boolean(),
});
export type WaBroadcastInput = z.infer<typeof waBroadcastSchema>;

/** Who a broadcast would reach right now. */
export type WaBroadcastCount = {
    /** Customers with a phone in the audience. */
    customers: number;
    /** Left out: said STOP / stopped by staff. */
    optedOut: number;
    /** Left out: have the app (when skipAppUsers). */
    onApp: number;
    /** Wrote to us in the last 24 hours — plain text, free. */
    free: number;
    /** Everyone else — the marketing template, paid. */
    paid: number;
    /** paid × the marketing rate, rupees. */
    cost: number;
};

export type WaBroadcastStats = { messaged: number; free: number; delivered: number; read: number; failed: number };

/** One approved marketing template the page can send. */
export type WaMarketingTemplate = { kind: string; name: string; body: string; appButton: string | null };

export type WaBroadcastRow = {
    id: number;
    name: string;
    waTemplateKind: string | null;
    audienceId: number | null;
    skipAppUsers: boolean;
    status: string;
    sentAt: string | null;
    scheduledAt: string | null;
    createdAt: string;
    createdBy: { name: string } | null;
    stats?: WaBroadcastStats | null;
};

export const WA_BROADCAST_SELECT = {
    id: true,
    name: true,
    waTemplateKind: true,
    audienceId: true,
    skipAppUsers: true,
    status: true,
    sentAt: true,
    scheduledAt: true,
    createdAt: true,
    createdBy: { select: { name: true } },
} as const;
