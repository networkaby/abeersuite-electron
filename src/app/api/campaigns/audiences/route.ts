import { NextResponse } from "next/server";
import { prisma, prismaWhereSaved } from "@/shared/lib/prisma/prismaClient";
import { handleApiError, validateRequest } from "@/shared/lib/api";
import { hasPermission } from "@/shared/lib/auth/permissions";
import { sidebarChildPermissionId } from "@/shared/lib/auth/sidebarModules";
import { audienceSchema, parseRules, describeRules } from "@/modules/campaigns/lib/audience";
import { resolveRules } from "@/modules/campaigns/lib/audienceServer";
import { allSegments } from "@/modules/campaigns/lib/customerSegments";
import { requireAudiencesPage, requireAudiencesRead } from "@/modules/campaigns/lib/campaignAccess";

/**
 * GET  /api/campaigns/audiences — every saved audience with its live count and
 *      a one-line summary (also the Broadcast audience picker), plus what the
 *      filter screen offers: customer segments, categories, customer groups.
 * POST /api/campaigns/audiences — save a new one (Audiences sidebar tick).
 */

export async function GET() {
    const { user, response } = await requireAudiencesRead();
    if (response) return response;

    const [rows, categories, groups] = await Promise.all([
        prisma.audience.findMany({ select: { id: true, name: true, rulesJson: true, updatedAt: true }, orderBy: { name: "asc" } }),
        prisma.invCategory.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
        prisma.customerGroup.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    ]);
    const segments = allSegments(groups).map(({ key, family, label }) => ({ key, family, label }));
    const names = {
        categories: new Map(categories.map((c) => [c.id, c.name])),
        groups: new Map(groups.map((g) => [g.id, g.name])),
        segments: new Map(segments.map((s) => [s.key, s.label])),
    };
    const audiences = await Promise.all(
        rows.map(async (r) => {
            const rules = parseRules(r.rulesJson);
            return { id: r.id, name: r.name, rules, summary: describeRules(rules, names), count: (await resolveRules(rules)).length, updatedAt: r.updatedAt };
        }),
    );
    return NextResponse.json({
        audiences,
        segments,
        categories,
        groups,
        canEdit: hasPermission(user, sidebarChildPermissionId("campaigns", "segments")),
    });
}

export async function POST(req: Request) {
    const { user, response } = await requireAudiencesPage();
    if (response) return response;
    const { data, error } = await validateRequest(req, audienceSchema);
    if (error) return error;
    try {
        const row = await prisma.audience.create({ data: { name: data.name, rulesJson: data.rules, createdById: user.id }, select: { id: true } });
        const saved = await prismaWhereSaved().audience.findUnique({ where: { id: row.id }, select: { id: true, name: true } });
        return NextResponse.json(saved);
    } catch (e) {
        return handleApiError(e, "Failed to save the audience");
    }
}
