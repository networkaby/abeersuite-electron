import { NextResponse } from "next/server";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { handleApiError, parseIdParam, validateRequest } from "@/shared/lib/api";
import { requireWaBroadcastPage } from "@/modules/campaigns/lib/campaignAccess";
import { WA_BROADCAST_SELECT, waBroadcastSchema } from "@/modules/campaigns/lib/waBroadcast";
import { marketingTemplates } from "@/modules/campaigns/lib/waBroadcastServer";

type Ctx = { params: Promise<{ id: string }> };

/** PATCH /api/campaigns/whatsapp/:id — change a draft. A sent one is history. */
export async function PATCH(req: Request, { params }: Ctx) {
    const { response } = await requireWaBroadcastPage();
    if (response) return response;
    const { id, error: idError } = await parseIdParam(params);
    if (idError) return idError;
    const { data, error } = await validateRequest(req, waBroadcastSchema);
    if (error) return error;
    try {
        const tpl = (await marketingTemplates()).find((t) => t.kind === data.waTemplateKind);
        if (!tpl) return NextResponse.json({ error: "That template is not an approved marketing template." }, { status: 400 });
        const { count } = await prisma.campaign.updateMany({
            where: { id, channel: "WHATSAPP", status: { not: "SENT" } },
            data: { ...data, title: tpl.name, body: tpl.body, audience: data.audienceId ? "AUDIENCE" : "ALL_PHONE" },
        });
        if (!count) return NextResponse.json({ error: "Not found, or already sent." }, { status: 409 });
        return NextResponse.json(await prisma.campaign.findUnique({ where: { id }, select: WA_BROADCAST_SELECT }));
    } catch (e) {
        return handleApiError(e, "Failed to save the broadcast");
    }
}

/** DELETE /api/campaigns/whatsapp/:id — a draft only. */
export async function DELETE(_req: Request, { params }: Ctx) {
    const { response } = await requireWaBroadcastPage();
    if (response) return response;
    const { id, error } = await parseIdParam(params);
    if (error) return error;
    const { count } = await prisma.campaign.deleteMany({ where: { id, channel: "WHATSAPP", status: { not: "SENT" } } });
    if (!count) return NextResponse.json({ error: "Not found, or already sent." }, { status: 409 });
    return NextResponse.json({ ok: true });
}
