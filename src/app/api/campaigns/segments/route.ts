import { NextResponse } from "next/server";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { resolveRules } from "@/modules/campaigns/lib/audienceServer";
import { allSegments } from "@/modules/campaigns/lib/customerSegments";
import { requireAudiencesRead } from "@/modules/campaigns/lib/campaignAccess";

/** GET /api/campaigns/segments — every customer segment with its live count (cached like audiences). */
export async function GET() {
    const { response } = await requireAudiencesRead();
    if (response) return response;
    const groups = await prisma.customerGroup.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } });
    const segments = await Promise.all(
        allSegments(groups).map(async (s) => ({ key: s.key, family: s.family, label: s.label, hint: s.hint, count: (await resolveRules(s.rules)).length })),
    );
    return NextResponse.json({ segments });
}
