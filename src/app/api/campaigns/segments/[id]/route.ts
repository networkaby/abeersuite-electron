import { NextResponse } from "next/server";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { handleApiError, parseIdParam, validateRequest } from "@/shared/lib/api";
import { segmentSchema } from "@/modules/campaigns/lib/segment";
import { requireSegmentsPage } from "@/modules/campaigns/lib/campaignAccess";

/**
 * PATCH  /api/campaigns/segments/:id — rename / change the rules.
 * DELETE /api/campaigns/segments/:id — remove it. A broadcast already sent keeps
 *        its own results; nothing else points at a segment row.
 */

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
    const { response } = await requireSegmentsPage();
    if (response) return response;
    const { id, error: idError } = await parseIdParam(params);
    if (idError) return idError;
    const { data, error } = await validateRequest(req, segmentSchema);
    if (error) return error;
    try {
        const { count } = await prisma.campaignSegment.updateMany({ where: { id }, data: { name: data.name, rulesJson: data.rules } });
        if (count === 0) return NextResponse.json({ error: "Segment not found" }, { status: 404 });
        return NextResponse.json({ id });
    } catch (e) {
        return handleApiError(e, "Failed to save the segment");
    }
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
    const { response } = await requireSegmentsPage();
    if (response) return response;
    const { id, error: idError } = await parseIdParam(params);
    if (idError) return idError;
    try {
        const { count } = await prisma.campaignSegment.deleteMany({ where: { id } });
        if (count === 0) return NextResponse.json({ error: "Segment not found" }, { status: 404 });
        return new NextResponse(null, { status: 204 });
    } catch (e) {
        return handleApiError(e, "Failed to delete the segment");
    }
}
