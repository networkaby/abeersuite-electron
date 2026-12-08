import { NextResponse } from "next/server";
import { validateRequest } from "@/shared/lib/api";
import { audienceRulesSchema } from "@/modules/campaigns/lib/audience";
import { resolveRules, sampleCustomers } from "@/modules/campaigns/lib/audienceServer";
import { requireAudiencesRead } from "@/modules/campaigns/lib/campaignAccess";

/** POST /api/campaigns/audiences/preview — live count + a few names for rules being built (not saved). */
export async function POST(req: Request) {
    const { response } = await requireAudiencesRead();
    if (response) return response;
    const { data, error } = await validateRequest(req, audienceRulesSchema);
    if (error) return error;
    const ids = await resolveRules(data);
    return NextResponse.json({ count: ids.length, sample: await sampleCustomers(ids) });
}
