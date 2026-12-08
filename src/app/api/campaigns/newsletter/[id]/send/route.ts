import { NextResponse, after } from "next/server";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { parseIdParam } from "@/shared/lib/api";
import { hasPermission } from "@/shared/lib/auth/permissions";
import { PERMISSIONS } from "@/shared/lib/constants/permissions";
import { isEmailConfigured } from "@/shared/lib/email/sendEmail";
import { requireNewsletterPage } from "@/modules/campaigns/lib/campaignAccess";
import { NEWSLETTER_FREE, startNewsletter } from "@/modules/campaigns/lib/newsletterServer";

/**
 * POST /api/campaigns/newsletter/:id/send — start sending now. Needs
 * `campaigns:send`. Moved to SENDING in one guarded update, so a double click
 * starts it once; today's share goes after the response, the rest with the
 * communications job on the next days.
 */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
    const { user, response } = await requireNewsletterPage();
    if (response) return response;
    if (!hasPermission(user, PERMISSIONS.CAMPAIGNS_SEND)) {
        return NextResponse.json({ error: "You do not have the Send campaigns tick." }, { status: 403 });
    }
    const { id, error } = await parseIdParam(params);
    if (error) return error;
    if (!(await isEmailConfigured())) {
        return NextResponse.json({ error: "Email sending is not set up — App Settings → Email (RESEND_API_KEY, EMAIL_FROM)." }, { status: 503 });
    }
    const { count } = await prisma.campaign.updateMany({
        where: { id, channel: "EMAIL", status: { in: ["DRAFT", "SCHEDULED"] } },
        data: { status: "SENDING", sentAt: new Date(), scheduledAt: null, updatedAt: NEWSLETTER_FREE },
    });
    if (!count) return NextResponse.json({ error: "This newsletter is already sending or sent." }, { status: 409 });

    after(() => startNewsletter(id));
    return NextResponse.json({ ok: true });
}
