import { NextResponse } from "next/server";
import { prisma, prismaWhereSaved } from "@/shared/lib/prisma/prismaClient";
import { handleApiError, validateRequest } from "@/shared/lib/api";
import { hasPermission } from "@/shared/lib/auth/permissions";
import { sidebarChildPermissionId } from "@/shared/lib/auth/sidebarModules";
import { segmentSchema, parseRules, describeRules } from "@/modules/campaigns/lib/segment";
import { resolveRules } from "@/modules/campaigns/lib/segmentServer";
import { requireSegmentsPage, requireSegmentsRead } from "@/modules/campaigns/lib/campaignAccess";

/**
 * GET  /api/campaigns/segments — every saved segment with its live count and a
 *      one-line summary (also the Broadcast audience picker), plus the category
 *      and customer-group lists the rule builder offers.
 * POST /api/campaigns/segments — save a new one (Segments sidebar tick).
 */

export async function GET() {
    const { user, response } = await requireSegmentsRead();
    if (response) return response;

    const [rows, categories, groups] = await Promise.all([
        prisma.campaignSegment.findMany({ select: { id: true, name: true, rulesJson: true, updatedAt: true }, orderBy: { name: "asc" } }),
        prisma.invCategory.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
        prisma.customerGroup.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    ]);
    const names = { categories: new Map(categories.map((c) => [c.id, c.name])), groups: new Map(groups.map((g) => [g.id, g.name])) };
    const segments = await Promise.all(
        rows.map(async (r) => {
            const rules = parseRules(r.rulesJson);
            return { id: r.id, name: r.name, rules, summary: describeRules(rules, names), count: (await resolveRules(rules)).length, updatedAt: r.updatedAt };
        }),
    );
    return NextResponse.json({
        segments,
        categories,
        groups,
        canEdit: hasPermission(user, sidebarChildPermissionId("campaigns", "segments")),
    });
}

export async function POST(req: Request) {
    const { user, response } = await requireSegmentsPage();
    if (response) return response;
    const { data, error } = await validateRequest(req, segmentSchema);
    if (error) return error;
    try {
        const row = await prisma.campaignSegment.create({ data: { name: data.name, rulesJson: data.rules, createdById: user.id }, select: { id: true } });
        const saved = await prismaWhereSaved().campaignSegment.findUnique({ where: { id: row.id }, select: { id: true, name: true } });
        return NextResponse.json(saved);
    } catch (e) {
        return handleApiError(e, "Failed to save the segment");
    }
}
