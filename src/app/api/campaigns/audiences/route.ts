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
 *      filter screen offers: segments, categories, customer groups, brands,
 *      owner seats, CRM tags.
 * POST /api/campaigns/audiences — save a new audience, or a segment with
 *      `kind: "SEGMENT"` (same filter screen; Audiences sidebar tick).
 */

export async function GET() {
    const { user, response } = await requireAudiencesRead();
    if (response) return response;

    const [rows, saved, categories, groups, brands, positions, tagRows] = await Promise.all([
        prisma.customerFilter.findMany({ where: { kind: "AUDIENCE" }, select: { id: true, name: true, rulesJson: true, updatedAt: true }, orderBy: { name: "asc" } }),
        prisma.customerFilter.findMany({ where: { kind: "SEGMENT" }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
        prisma.invCategory.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
        prisma.customerGroup.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
        prisma.invBrand.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
        prisma.position.findMany({ select: { id: true, title: true }, orderBy: { title: "asc" } }),
        prisma.$queryRaw<{ tag: string }[]>`SELECT DISTINCT unnest("tags") AS tag FROM "Person" ORDER BY 1`,
    ]);
    const segments = [
        ...allSegments(groups).map(({ key, family, label }) => ({ key, family, label })),
        ...saved.map((s) => ({ key: `saved:${s.id}`, family: "My segments", label: s.name })),
    ];
    const names = {
        categories: new Map(categories.map((c) => [c.id, c.name])),
        groups: new Map(groups.map((g) => [g.id, g.name])),
        segments: new Map(segments.map((s) => [s.key, s.label])),
        brands: new Map(brands.map((b) => [b.id, b.name])),
        positions: new Map(positions.map((p) => [p.id, p.title])),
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
        brands,
        positions: positions.map((p) => ({ id: p.id, name: p.title })),
        tags: tagRows.map((t) => t.tag).filter(Boolean),
        canEdit: hasPermission(user, sidebarChildPermissionId("campaigns", "segments")),
    });
}

export async function POST(req: Request) {
    const { user, response } = await requireAudiencesPage();
    if (response) return response;
    const { data, error } = await validateRequest(req, audienceSchema);
    if (error) return error;
    try {
        // A segment does not pick other segments: one level keeps the rules readable.
        const rules = data.kind === "SEGMENT" ? { ...data.rules, segments: [] } : data.rules;
        const row = await prisma.customerFilter.create({ data: { kind: data.kind, name: data.name, rulesJson: rules, createdById: user.id }, select: { id: true } });
        const saved = await prismaWhereSaved().customerFilter.findUnique({ where: { id: row.id }, select: { id: true, kind: true, name: true } });
        return NextResponse.json(saved);
    } catch (e) {
        return handleApiError(e, "Failed to save the audience");
    }
}
