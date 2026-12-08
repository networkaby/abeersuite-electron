import "server-only";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { phoneMatchKey } from "@/shared/lib/format/phone";

/**
 * "No offers" on WhatsApp, SMS and the customer app — the MarketingOptOut
 * table. Email keeps its own list (email/unsubscribe.ts). Every sender of
 * marketing on these channels asks here first; bills, receipts, repair
 * updates and due reminders never do (they are not marketing).
 */

export const OPT_OUT_CHANNELS = ["WHATSAPP", "SMS", "APP"] as const;
export type OptOutChannel = (typeof OPT_OUT_CHANNELS)[number];
export type OptOutSource = "CUSTOMER" | "STAFF";

/** A reply that means "stop the offers" / "start them again" — WhatsApp's own wording. */
const STOP_WORDS = /^\s*(stop|unsubscribe|stop promotions)\s*[.!]?\s*$/i;
const START_WORDS = /^\s*(start|subscribe)\s*[.!]?\s*$/i;

export function readStopReply(text: string | null | undefined): "STOP" | "START" | null {
    if (!text) return null;
    if (STOP_WORDS.test(text)) return "STOP";
    if (START_WORDS.test(text)) return "START";
    return null;
}

/** The stored key: a 10-digit phone key for WHATSAPP / SMS, the Person id for APP. */
export function optOutKey(channel: OptOutChannel, value: string | number): string | null {
    if (channel === "APP") {
        const id = Number(value);
        return Number.isInteger(id) && id > 0 ? String(id) : null;
    }
    return phoneMatchKey(String(value));
}

export async function optOutMarketing(d: {
    channel: OptOutChannel;
    key: string;
    personId?: number | null;
    source: OptOutSource;
    createdById?: number | null;
}): Promise<void> {
    const data = { personId: d.personId ?? null, source: d.source, createdById: d.createdById ?? null };
    await prisma.marketingOptOut.upsert({
        where: { channel_key: { channel: d.channel, key: d.key } },
        create: { channel: d.channel, key: d.key, ...data },
        update: {},
    });
}

export async function optInMarketing(channel: OptOutChannel, key: string): Promise<void> {
    await prisma.marketingOptOut.deleteMany({ where: { channel, key } });
}

export async function isMarketingOptedOut(channel: OptOutChannel, value: string | number): Promise<boolean> {
    const key = optOutKey(channel, value);
    if (!key) return false;
    return (await prisma.marketingOptOut.count({ where: { channel, key } })) > 0;
}

/** Customers who switched app offers off — a campaign skips them. */
export async function appOptedOutPersonIds(): Promise<Set<number>> {
    const rows = await prisma.marketingOptOut.findMany({ where: { channel: "APP" }, select: { key: true } });
    return new Set(rows.map((r) => Number(r.key)));
}
