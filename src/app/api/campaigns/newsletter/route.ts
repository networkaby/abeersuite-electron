import { NextResponse } from "next/server";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { handleApiError, validateRequest } from "@/shared/lib/api";
import { hasPermission } from "@/shared/lib/auth/permissions";
import { PERMISSIONS } from "@/shared/lib/constants/permissions";
import { NEWSLETTER_DAILY_CAP } from "@/shared/lib/constants/campaigns";
import { isEmailConfigured } from "@/shared/lib/email/sendEmail";
import { requireNewsletterPage } from "@/modules/campaigns/lib/campaignAccess";
import { NEWSLETTER_SELECT, newsletterData, newsletterSchema } from "@/modules/campaigns/lib/newsletter";
import { newsletterStats } from "@/modules/campaigns/lib/newsletterServer";


/**
 * GET  /api/campaigns/newsletter — newsletters (Campaign channel EMAIL), newest
 *      first, with results; saved audiences; whether email is set up and this
 *      user may send.
 * POST /api/campaigns/newsletter — save a new one as a draft.
 */
export async function GET() {
    const { user, response } = await requireNewsletterPage();
    if (response) return response;
    try {
        const [rows, audiences, ready] = await Promise.all([
            prisma.campaign.findMany({ where: { channel: "EMAIL" }, select: NEWSLETTER_SELECT, orderBy: { createdAt: "desc" }, take: 100 }),
            prisma.customerFilter.findMany({ where: { kind: "AUDIENCE" }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
            isEmailConfigured().catch(() => false),
        ]);
        const stats = await newsletterStats(rows);
        return NextResponse.json({
            newsletters: rows.map((r) => ({ ...r, stats: stats[r.id] ?? null })),
            audiences,
            ready,
            dailyCap: NEWSLETTER_DAILY_CAP,
            canSend: hasPermission(user, PERMISSIONS.CAMPAIGNS_SEND),
        });
    } catch (e) {
        return handleApiError(e, "Failed to load newsletters");
    }
}

export async function POST(req: Request) {
    const { user, response } = await requireNewsletterPage();
    if (response) return response;
    const { data, error } = await validateRequest(req, newsletterSchema);
    if (error) return error;
    try {
        const row = await prisma.campaign.create({
            data: { ...newsletterData(data), channel: "EMAIL", status: "DRAFT", createdById: user.id },
            select: NEWSLETTER_SELECT,
        });
        return NextResponse.json(row);
    } catch (e) {
        return handleApiError(e, "Failed to save the newsletter");
    }
}
