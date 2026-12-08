import { NextResponse } from "next/server";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { requireCampaignsPage } from "@/modules/campaigns/lib/campaignAccess";
import { appOptedOutPersonIds } from "@/shared/lib/consent/marketingOptOut";
import { resolveAudience } from "@/modules/campaigns/lib/audienceServer";

/**
 * GET /api/campaigns/options — what the editor offers:
 * - coupons a campaign may carry: active, typed by code, not tied to one
 *   customer, not expired. Picked only — the Retention pages own them.
 * - audience size: devices and customers with notifications on right now,
 *   minus those who switched app offers off — within `?audienceId=` when given.
 * - saved audiences to pick from (Campaigns → Audiences).
 */
export async function GET(req: Request) {
    const { response } = await requireCampaignsPage();
    if (response) return response;

    const now = new Date();
    // The audience a campaign really reaches: app offers switched off are left out.
    const optedOut = await appOptedOutPersonIds();
    const audienceId = Number(new URL(req.url).searchParams.get("audienceId")) || null;
    const only = audienceId ? await resolveAudience(audienceId).catch(() => [] as number[]) : null;
    const who = { personId: { notIn: [...optedOut], ...(only ? { in: only } : {}) } };
    const [coupons, devices, customers, audiences] = await Promise.all([
        prisma.coupon.findMany({
            where: {
                isActive: true,
                code: { not: null },
                ownerAccountId: null,
                OR: [{ endsAt: null }, { endsAt: { gt: now } }],
            },
            select: { id: true, code: true, name: true, endsAt: true },
            orderBy: { name: "asc" },
        }),
        prisma.pushSubscription.count({ where: who }),
        prisma.pushSubscription.groupBy({ by: ["personId"], where: who }).then((g) => g.length),
        prisma.customerFilter.findMany({ where: { kind: "AUDIENCE" }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    ]);

    return NextResponse.json({ coupons, audiences, audience: { ALL_PUSH: { devices, customers } } });
}
