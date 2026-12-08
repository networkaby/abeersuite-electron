import { NextResponse } from "next/server";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { handleApiError, parseIdParam, validateRequest } from "@/shared/lib/api";
import { hasPermission } from "@/shared/lib/auth/permissions";
import { PERMISSIONS } from "@/shared/lib/constants/permissions";
import { campaignScheduleSchema, scheduleTimeError } from "@/modules/campaigns/lib/campaign";
import { requireNewsletterPage } from "@/modules/campaigns/lib/campaignAccess";
import { NEWSLETTER_SELECT } from "@/modules/campaigns/lib/newsletter";

/**
 * POST /api/campaigns/newsletter/:id/schedule — { at: ISO } puts it on the
 * schedule (or moves its time); { at: null } takes it off, back to Draft. The
 * communications job starts it at the first run on or after `at`
 * (runNewsletters). Needs `campaigns:send`, like Send now.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
    const { user, response } = await requireNewsletterPage();
    if (response) return response;
    if (!hasPermission(user, PERMISSIONS.CAMPAIGNS_SEND)) {
        return NextResponse.json({ error: "You do not have the Send campaigns tick." }, { status: 403 });
    }
    const { id, error: idError } = await parseIdParam(params);
    if (idError) return idError;
    const { data, error } = await validateRequest(req, campaignScheduleSchema);
    if (error) return error;
    const at = data.at ? new Date(data.at) : null;
    if (at) {
        const bad = scheduleTimeError(at);
        if (bad) return NextResponse.json({ error: bad }, { status: 400 });
    }
    try {
        const { count } = await prisma.campaign.updateMany({
            where: at ? { id, channel: "EMAIL", status: { in: ["DRAFT", "SCHEDULED"] } } : { id, channel: "EMAIL", status: "SCHEDULED" },
            data: at ? { status: "SCHEDULED", scheduledAt: at } : { status: "DRAFT", scheduledAt: null },
        });
        if (!count) return NextResponse.json({ error: at ? "Not found, or already sending." : "This newsletter is not scheduled." }, { status: 409 });
        return NextResponse.json(await prisma.campaign.findUnique({ where: { id }, select: NEWSLETTER_SELECT }));
    } catch (e) {
        return handleApiError(e, "Failed to schedule the newsletter");
    }
}
