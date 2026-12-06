import { NextResponse } from "next/server";
import { handleApiError } from "@/shared/lib/api";
import { requireIncomingKey } from "@/modules/incoming/lib/incomingApi";
import { AdsChangedError } from "@/shared/lib/shop/shopAdsStore";
import { AgentAdError, deleteAgentAd, patchAgentAdSchema, updateAgentAd, zodMessage } from "@/modules/ecommerce/lib/agentAds";

/**
 * PATCH  /api/agent/ads/:id — change one of Claude's own ads; send only what
 *        changes (same fields as POST, no `kind`). In Draft mode the ad goes
 *        back to switched off. Answer: { mode, note, ad }.
 * DELETE /api/agent/ads/:id — remove one of Claude's own ads. Answer: { deleted }.
 * A staff ad answers 403.
 */

function fail(e: unknown, what: string) {
    if (e instanceof AgentAdError) return NextResponse.json({ error: e.message }, { status: e.status });
    if (e instanceof AdsChangedError) return NextResponse.json({ error: "The ad list is busy — try again in a moment" }, { status: 409 });
    return handleApiError(e, what);
}

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
    if (!(await requireIncomingKey(req, "SHOP_ADS"))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    const { id } = await ctx.params;
    const parsed = patchAgentAdSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: zodMessage(parsed.error) }, { status: 400 });
    try {
        return NextResponse.json(await updateAgentAd(id, parsed.data));
    } catch (e) {
        return fail(e, "Failed to save the ad");
    }
}

export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
    if (!(await requireIncomingKey(req, "SHOP_ADS"))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    const { id } = await ctx.params;
    try {
        return NextResponse.json(await deleteAgentAd(id));
    } catch (e) {
        return fail(e, "Failed to delete the ad");
    }
}
