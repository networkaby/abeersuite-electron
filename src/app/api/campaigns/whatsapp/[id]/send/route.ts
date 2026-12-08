import { NextResponse, after } from "next/server";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { parseIdParam } from "@/shared/lib/api";
import { hasPermission } from "@/shared/lib/auth/permissions";
import { PERMISSIONS } from "@/shared/lib/constants/permissions";
import { requireWaBroadcastPage } from "@/modules/campaigns/lib/campaignAccess";
import { isCustomKind } from "@/shared/lib/whatsapp/billTemplates";
import { isTemplateApiConfigured } from "@/shared/lib/whatsapp/metaTemplates";
import { marketingTemplates, sendWaBroadcast } from "@/modules/campaigns/lib/waBroadcastServer";

/**
 * POST /api/campaigns/whatsapp/:id/send — send it now. Needs `campaigns:send`.
 * Marked SENT first in one guarded update, so a double click sends once; the
 * messages go out after the response.
 */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
    const { user, response } = await requireWaBroadcastPage();
    if (response) return response;
    if (!hasPermission(user, PERMISSIONS.CAMPAIGNS_SEND)) {
        return NextResponse.json({ error: "You do not have the Send campaigns tick." }, { status: 403 });
    }
    const { id, error } = await parseIdParam(params);
    if (error) return error;
    if (!(await isTemplateApiConfigured())) {
        return NextResponse.json({ error: "WhatsApp is not set up — App Settings → WhatsApp numbers, switch one to “Use for bills”." }, { status: 503 });
    }
    const row = await prisma.campaign.findUnique({ where: { id }, select: { channel: true, waTemplateKind: true } });
    if (!row || row.channel !== "WHATSAPP") return NextResponse.json({ error: "Broadcast not found" }, { status: 404 });
    if (!row.waTemplateKind || !isCustomKind(row.waTemplateKind) || !(await marketingTemplates()).some((t) => t.kind === row.waTemplateKind)) {
        return NextResponse.json({ error: "Its template is no longer an approved marketing template — pick another." }, { status: 409 });
    }
    const { count } = await prisma.campaign.updateMany({ where: { id, status: { not: "SENT" } }, data: { status: "SENT", sentAt: new Date() } });
    if (!count) return NextResponse.json({ error: "This broadcast was already sent." }, { status: 409 });

    after(() => sendWaBroadcast(id));
    return NextResponse.json({ ok: true });
}
