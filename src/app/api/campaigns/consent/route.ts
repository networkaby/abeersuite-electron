import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { handleApiError, validateRequest } from "@/shared/lib/api";
import { hasPermission } from "@/shared/lib/auth/permissions";
import { PERMISSIONS } from "@/shared/lib/constants/permissions";
import { requireConsentEdit, requireConsentPage } from "@/modules/campaigns/lib/campaignAccess";
import { optOut as emailOptOut } from "@/shared/lib/email/unsubscribe";
import { optInMarketing, optOutKey, optOutMarketing, type OptOutChannel } from "@/shared/lib/consent/marketingOptOut";
import { ownersByPhone } from "@/modules/message/lib/customerMessages";
import { PUSH_ACTIVE_DAYS } from "@/shared/lib/constants/campaigns";

/**
 * Who said no to offers, per channel (Campaigns → Consent).
 *
 * GET    ?channel=EMAIL|WHATSAPP|APP|SMS&q=&page= — that channel's list, newest
 *        first, 50 a page, searched by address / name; the count on every
 *        channel; customers with app notifications on (phones seen in the last
 *        PUSH_ACTIVE_DAYS days, app offers off left out).
 * POST   {channel, value} — stop offers by hand when a customer asks by phone or
 *        in person (`campaigns:consent:edit`). value = email for EMAIL, a phone
 *        for the rest (APP finds the customer by that phone).
 * DELETE ?channel=&key= — offers again, when the customer asks (same tick).
 *
 * Email lives in EmailOptOut (its unsubscribe link); the rest in MarketingOptOut
 * (WhatsApp STOP reply, the app's "Offers and news" switch, staff).
 */

const PAGE = 50;
const CHANNELS = ["EMAIL", "WHATSAPP", "APP", "SMS"] as const;
type Channel = (typeof CHANNELS)[number];

export type ConsentRow = { key: string; label: string; name: string | null; source: string; createdAt: Date };

const postSchema = z.object({ channel: z.enum(CHANNELS), value: z.string().trim().min(1).max(200) });

export async function GET(req: Request) {
    const { user, response } = await requireConsentPage();
    if (response) return response;

    const params = new URL(req.url).searchParams;
    const channel = (CHANNELS as readonly string[]).includes(params.get("channel") ?? "") ? (params.get("channel") as Channel) : "EMAIL";
    const q = params.get("q")?.trim().toLowerCase() ?? "";
    const page = Math.max(0, Number(params.get("page")) || 0);
    const since = new Date(Date.now() - PUSH_ACTIVE_DAYS * 864e5);

    try {
        const [rows, total, emailCount, grouped, appOff] = await Promise.all([
            listChannel(channel, q, page),
            countChannel(channel, q),
            prisma.emailOptOut.count(),
            prisma.marketingOptOut.groupBy({ by: ["channel"], _count: { _all: true } }),
            prisma.marketingOptOut.findMany({ where: { channel: "APP" }, select: { key: true } }).then((r) => r.map((x) => Number(x.key))),
        ]);
        const active = { lastSeenAt: { gte: since }, personId: { notIn: appOff } };
        const [pushCustomers, pushDevices] = await Promise.all([
            prisma.pushSubscription.groupBy({ by: ["personId"], where: active }).then((g) => g.length),
            prisma.pushSubscription.count({ where: active }),
        ]);
        const counts: Record<Channel, number> = { EMAIL: emailCount, WHATSAPP: 0, APP: 0, SMS: 0 };
        for (const g of grouped) if (g.channel in counts) counts[g.channel as Channel] = g._count._all;

        return NextResponse.json(
            {
                channel,
                rows,
                total,
                pageSize: PAGE,
                counts,
                push: { customers: pushCustomers, devices: pushDevices, days: PUSH_ACTIVE_DAYS },
                canEdit: hasPermission(user, PERMISSIONS.CAMPAIGNS_CONSENT_EDIT),
            },
            { headers: { "Cache-Control": "private, max-age=60" } },
        );
    } catch (e) {
        return handleApiError(e, "Failed to load consent");
    }
}

async function listChannel(channel: Channel, q: string, page: number): Promise<ConsentRow[]> {
    if (channel === "EMAIL") {
        const emails = await prisma.emailOptOut.findMany({
            where: q ? { email: { contains: q } } : {},
            orderBy: { createdAt: "desc" },
            skip: page * PAGE,
            take: PAGE,
        });
        return emails.map((e) => ({ key: e.email, label: e.email, name: null, source: "CUSTOMER", createdAt: e.createdAt }));
    }
    const rows = await prisma.marketingOptOut.findMany({
        where: { channel, ...(q ? { OR: [{ key: { contains: q } }, { personId: { in: await personIdsByName(q) } }] } : {}) },
        orderBy: { createdAt: "desc" },
        skip: page * PAGE,
        take: PAGE,
    });
    const ids = rows.map((r) => r.personId).filter((id): id is number => id != null);
    const people = ids.length ? await prisma.person.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : [];
    const nameOf = new Map(people.map((p) => [p.id, p.name]));
    return rows.map((r) => ({
        key: r.key,
        label: channel === "APP" ? (nameOf.get(r.personId ?? 0) ?? `Customer #${r.key}`) : `+91 ${r.key}`,
        name: channel === "APP" ? null : (nameOf.get(r.personId ?? 0) ?? null),
        source: r.source,
        createdAt: r.createdAt,
    }));
}

async function countChannel(channel: Channel, q: string): Promise<number> {
    if (channel === "EMAIL") return prisma.emailOptOut.count({ where: q ? { email: { contains: q } } : {} });
    return prisma.marketingOptOut.count({
        where: { channel, ...(q ? { OR: [{ key: { contains: q } }, { personId: { in: await personIdsByName(q) } }] } : {}) },
    });
}

/** Opted-out customers whose name matches — searched only among opted-out rows. */
async function personIdsByName(q: string): Promise<number[]> {
    const ids = await prisma.marketingOptOut.findMany({ where: { personId: { not: null } }, select: { personId: true } });
    if (!ids.length) return [];
    const people = await prisma.person.findMany({
        where: { id: { in: ids.map((r) => r.personId!) }, name: { contains: q, mode: "insensitive" } },
        select: { id: true },
    });
    return people.map((p) => p.id);
}

export async function POST(req: Request) {
    const { user, response } = await requireConsentEdit();
    if (response) return response;
    const { data, error } = await validateRequest(req, postSchema);
    if (error) return error;

    try {
        if (data.channel === "EMAIL") {
            const email = data.value.toLowerCase();
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ error: "Enter a valid email" }, { status: 400 });
            await emailOptOut(email);
            return NextResponse.json({ ok: true });
        }
        const phone = optOutKey("WHATSAPP", data.value);
        if (!phone) return NextResponse.json({ error: "Enter a 10-digit mobile number" }, { status: 400 });
        const owner = (await ownersByPhone([phone])).get(phone);
        const personId = owner?.kind === "person" ? owner.id : null;
        const createdById = user?.id ? Number(user.id) || null : null;

        if (data.channel === "APP") {
            if (!personId) return NextResponse.json({ error: "No customer has this number" }, { status: 400 });
            await optOutMarketing({ channel: "APP", key: String(personId), personId, source: "STAFF", createdById });
        } else {
            await optOutMarketing({ channel: data.channel as OptOutChannel, key: phone, personId, source: "STAFF", createdById });
        }
        return NextResponse.json({ ok: true });
    } catch (e) {
        return handleApiError(e, "Failed to stop offers");
    }
}

export async function DELETE(req: Request) {
    const { response } = await requireConsentEdit();
    if (response) return response;

    const params = new URL(req.url).searchParams;
    const channel = params.get("channel") ?? "EMAIL";
    const key = params.get("key")?.trim() ?? params.get("email")?.trim();
    if (!key || !(CHANNELS as readonly string[]).includes(channel)) return NextResponse.json({ error: "Which one?" }, { status: 400 });
    try {
        if (channel === "EMAIL") await prisma.emailOptOut.deleteMany({ where: { email: key.toLowerCase() } });
        else await optInMarketing(channel as OptOutChannel, key);
        return NextResponse.json({ ok: true });
    } catch (e) {
        return handleApiError(e, "Failed to turn offers back on");
    }
}
