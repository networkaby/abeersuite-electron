import { NextResponse } from "next/server";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { handleApiError, parseIdParam, validateRequest } from "@/shared/lib/api";
import { requireNewsletterPage } from "@/modules/campaigns/lib/campaignAccess";
import { NEWSLETTER_SELECT, newsletterData, newsletterSchema } from "@/modules/campaigns/lib/newsletter";

type Ctx = { params: Promise<{ id: string }> };
const EDITABLE = { in: ["DRAFT", "SCHEDULED"] };

/** PATCH /api/campaigns/newsletter/:id — change a draft or a scheduled one. Once sending, it is history. */
export async function PATCH(req: Request, { params }: Ctx) {
    const { response } = await requireNewsletterPage();
    if (response) return response;
    const { id, error: idError } = await parseIdParam(params);
    if (idError) return idError;
    const { data, error } = await validateRequest(req, newsletterSchema);
    if (error) return error;
    try {
        const { count } = await prisma.campaign.updateMany({ where: { id, channel: "EMAIL", status: EDITABLE }, data: newsletterData(data) });
        if (!count) return NextResponse.json({ error: "Not found, or already sending." }, { status: 409 });
        return NextResponse.json(await prisma.campaign.findUnique({ where: { id }, select: NEWSLETTER_SELECT }));
    } catch (e) {
        return handleApiError(e, "Failed to save the newsletter");
    }
}

/** DELETE /api/campaigns/newsletter/:id — a draft or scheduled one only. */
export async function DELETE(_req: Request, { params }: Ctx) {
    const { response } = await requireNewsletterPage();
    if (response) return response;
    const { id, error } = await parseIdParam(params);
    if (error) return error;
    const { count } = await prisma.campaign.deleteMany({ where: { id, channel: "EMAIL", status: EDITABLE } });
    if (!count) return NextResponse.json({ error: "Not found, or already sending." }, { status: 409 });
    return NextResponse.json({ ok: true });
}
