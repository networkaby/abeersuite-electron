import { NextResponse } from "next/server";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { parseRules, describeRules } from "@/modules/campaigns/lib/audience";
import { resolveRules } from "@/modules/campaigns/lib/audienceServer";
import { allSegments } from "@/modules/campaigns/lib/customerSegments";
import { requireAudiencesRead } from "@/modules/campaigns/lib/campaignAccess";

/**
 * GET /api/campaigns/segments — every segment with its live count (cached like
 * audiences): the automatic ones, then the ones staff saved ("My segments",
 * with `id` and `rules` so the page can edit them).
 */
export async function GET() {
    const { response } = await requireAudiencesRead();
    if (response) return response;
    const [groups, saved, categories, brands, positions] = await Promise.all([
        prisma.customerGroup.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
        prisma.customerFilter.findMany({ where: { kind: "SEGMENT" }, select: { id: true, name: true, rulesJson: true }, orderBy: { name: "asc" } }),
        prisma.invCategory.findMany({ select: { id: true, name: true } }),
        prisma.invBrand.findMany({ select: { id: true, name: true } }),
        prisma.position.findMany({ select: { id: true, title: true } }),
    ]);
    const names = { categories: new Map(categories.map((c) => [c.id, c.name])), groups: new Map(groups.map((g) => [g.id, g.name])),
        brands: new Map(brands.map((b) => [b.id, b.name])),
        positions: new Map(positions.map((p) => [p.id, p.title])),
    };
    const builtIn = allSegments(groups).map(async (s) => ({ key: s.key, family: s.family, label: s.label, hint: s.hint, count: (await resolveRules(s.rules)).length }));
    const mine = saved.map(async (s) => {
        const rules = parseRules(s.rulesJson);
        return { key: `saved:${s.id}`, id: s.id, family: "My segments", label: s.name, hint: describeRules(rules, names), rules, count: (await resolveRules(rules)).length };
    });
    return NextResponse.json({ segments: await Promise.all([...builtIn, ...mine]) });
}
