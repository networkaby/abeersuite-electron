import { NextResponse } from "next/server";
import { validateRequest } from "@/shared/lib/api";
import { segmentRulesSchema } from "@/modules/campaigns/lib/segment";
import { resolveRules } from "@/modules/campaigns/lib/segmentServer";
import { requireSegmentsPage } from "@/modules/campaigns/lib/campaignAccess";

/** POST /api/campaigns/segments/preview — the live count while rules are being built (not saved). */
export async function POST(req: Request) {
    const { response } = await requireSegmentsPage();
    if (response) return response;
    const { data, error } = await validateRequest(req, segmentRulesSchema);
    if (error) return error;
    return NextResponse.json({ count: (await resolveRules(data)).length });
}
