import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { handleApiError, validateRequest } from "@/shared/lib/api";
import { requirePortalCustomer } from "@/shared/lib/auth/portalAuthGuard";
import { phoneMatchKey } from "@/shared/lib/format/phone";
import { optInMarketing, optOutMarketing } from "@/shared/lib/consent/marketingOptOut";
import { optOut as emailOptOut } from "@/shared/lib/email/unsubscribe";

/**
 * GET /api/portal/consent — the signed-in customer's "Offers and news"
 *     switches: app, WhatsApp (every phone on the profile), email (every email).
 * PUT /api/portal/consent {channel, on} — switch one. Off = no offers on that
 *     channel; bills, receipts and repair updates still come.
 */

const CHANNELS = ["APP", "WHATSAPP", "EMAIL"] as const;
const putSchema = z.object({ channel: z.enum(CHANNELS), on: z.boolean() });

async function contactsOf(personId: number) {
    const [phones, emails] = await Promise.all([
        prisma.phone.findMany({ where: { personId }, select: { phone: true } }),
        prisma.email.findMany({ where: { personId }, select: { email: true } }),
    ]);
    return {
        phoneKeys: Array.from(new Set(phones.map((p) => phoneMatchKey(p.phone)).filter((k): k is string => !!k))),
        emails: Array.from(new Set(emails.map((e) => e.email.trim().toLowerCase()).filter(Boolean))),
    };
}

export async function GET() {
    const { customerId, response } = await requirePortalCustomer();
    if (response) return response;
    try {
        const { phoneKeys, emails } = await contactsOf(customerId);
        const [app, wa, mail] = await Promise.all([
            prisma.marketingOptOut.count({ where: { channel: "APP", key: String(customerId) } }),
            phoneKeys.length ? prisma.marketingOptOut.count({ where: { channel: "WHATSAPP", key: { in: phoneKeys } } }) : 0,
            emails.length ? prisma.emailOptOut.count({ where: { email: { in: emails } } }) : 0,
        ]);
        return NextResponse.json(
            {
                APP: { on: app === 0, available: true },
                WHATSAPP: { on: wa === 0, available: phoneKeys.length > 0 },
                EMAIL: { on: mail === 0, available: emails.length > 0 },
            },
            { headers: { "Cache-Control": "private, no-store" } },
        );
    } catch (e) {
        return handleApiError(e, "Failed to load your offer settings");
    }
}

export async function PUT(req: Request) {
    const { customerId, response } = await requirePortalCustomer();
    if (response) return response;
    const { data, error } = await validateRequest(req, putSchema);
    if (error) return error;

    try {
        const { channel, on } = data;
        if (channel === "APP") {
            const key = String(customerId);
            if (on) await optInMarketing("APP", key);
            else await optOutMarketing({ channel: "APP", key, personId: customerId, source: "CUSTOMER" });
        } else if (channel === "WHATSAPP") {
            const { phoneKeys } = await contactsOf(customerId);
            for (const key of phoneKeys) {
                if (on) await optInMarketing("WHATSAPP", key);
                else await optOutMarketing({ channel: "WHATSAPP", key, personId: customerId, source: "CUSTOMER" });
            }
        } else {
            const { emails } = await contactsOf(customerId);
            if (on) await prisma.emailOptOut.deleteMany({ where: { email: { in: emails } } });
            else for (const e of emails) await emailOptOut(e);
        }
        return NextResponse.json({ ok: true });
    } catch (e) {
        return handleApiError(e, "Failed to save your offer settings");
    }
}
