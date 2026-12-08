import { NextResponse } from "next/server";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { handleApiError, validateRequest } from "@/shared/lib/api";
import { hasPermission } from "@/shared/lib/auth/permissions";
import { PERMISSIONS } from "@/shared/lib/constants/permissions";
import { requireWaBroadcastPage } from "@/modules/campaigns/lib/campaignAccess";
import { WA_BROADCAST_SELECT, waBroadcastSchema } from "@/modules/campaigns/lib/waBroadcast";
import { marketingTemplates, waBroadcastStats } from "@/modules/campaigns/lib/waBroadcastServer";
import { isTemplateApiConfigured } from "@/shared/lib/whatsapp/metaTemplates";
import { WA_MARKETING_RATE_RUPEES } from "@/shared/lib/constants/campaigns";

/**
 * GET  /api/campaigns/whatsapp — WhatsApp broadcasts (Campaign channel WHATSAPP),
 *      newest first, with results; the approved marketing templates; saved
 *      audiences; whether WhatsApp is set up and this user may send.
 * POST /api/campaigns/whatsapp — save a new one as a draft.
 */
export async function GET() {
    const { user, response } = await requireWaBroadcastPage();
    if (response) return response;

    const [rows, templates, audiences, ready] = await Promise.all([
        prisma.campaign.findMany({ where: { channel: "WHATSAPP" }, select: WA_BROADCAST_SELECT, orderBy: { createdAt: "desc" } }),
        marketingTemplates().catch(() => []),
        prisma.customerFilter.findMany({ where: { kind: "AUDIENCE" }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
        isTemplateApiConfigured().catch(() => false),
    ]);
    const stats = await waBroadcastStats(rows.filter((r) => r.status === "SENT").map((r) => r.id));
    return NextResponse.json({
        broadcasts: rows.map((r) => ({
            ...r,
            stats: stats[r.id] ?? (r.status === "SENT" ? { messaged: 0, free: 0, delivered: 0, read: 0, failed: 0 } : null),
        })),
        templates,
        audiences,
        ready,
        rate: WA_MARKETING_RATE_RUPEES,
        canSend: hasPermission(user, PERMISSIONS.CAMPAIGNS_SEND),
    });
}

export async function POST(req: Request) {
    const { user, response } = await requireWaBroadcastPage();
    if (response) return response;
    const { data, error } = await validateRequest(req, waBroadcastSchema);
    if (error) return error;
    try {
        const tpl = (await marketingTemplates()).find((t) => t.kind === data.waTemplateKind);
        if (!tpl) return NextResponse.json({ error: "That template is not an approved marketing template." }, { status: 400 });
        const row = await prisma.campaign.create({
            // title / body keep the template's name and words, so lists and reports read without a join.
            data: {
                ...data,
                channel: "WHATSAPP",
                title: tpl.name,
                body: tpl.body,
                audience: data.audienceId ? "AUDIENCE" : "ALL_PHONE",
                status: "DRAFT",
                createdById: user.id,
            },
            select: WA_BROADCAST_SELECT,
        });
        return NextResponse.json(row);
    } catch (e) {
        return handleApiError(e, "Failed to save the broadcast");
    }
}
