import { NextResponse } from "next/server";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { requireCampaignsPage } from "@/modules/campaigns/lib/campaignAccess";
import { appOptedOutPersonIds } from "@/shared/lib/consent/marketingOptOut";

/**
 * GET /api/campaigns/options — what the editor offers:
 * - coupons a campaign may carry: active, typed by code, not tied to one
 *   customer, not expired. Picked only — the Retention pages own them.
 * - audience size: devices and customers with notifications on right now,
 *   minus those who switched app offers off.
 */
export async function GET() {
    const { response } = await requireCampaignsPage();
    if (response) return response;

    const now = new Date();
    // The audience a campaign really reaches: app offers switched off are left out.
    const optedOut = await appOptedOutPersonIds();
    const [coupons, devices, customers] = await Promise.all([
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
        prisma.pushSubscription.count({ where: { personId: { notIn: [...optedOut] } } }),
        prisma.pushSubscription.groupBy({ by: ["personId"], where: { personId: { notIn: [...optedOut] } } }).then((g) => g.length),
    ]);

    return NextResponse.json({ coupons, audience: { ALL_PUSH: { devices, customers } } });
}
