import { NextResponse } from "next/server";
import { requireWaBroadcastPage } from "@/modules/campaigns/lib/campaignAccess";
import { countWaBroadcast } from "@/modules/campaigns/lib/waBroadcastServer";

/**
 * GET /api/campaigns/whatsapp/count?audienceId=&skipApp=1 — who a broadcast
 * would reach right now: free (wrote in 24 h), paid, left out, and the cost.
 */
export async function GET(req: Request) {
    const { response } = await requireWaBroadcastPage();
    if (response) return response;
    const q = new URL(req.url).searchParams;
    const audienceId = Number(q.get("audienceId")) || null;
    try {
        return NextResponse.json(await countWaBroadcast(audienceId, q.get("skipApp") === "1"));
    } catch (e) {
        return NextResponse.json({ error: e instanceof Error ? e.message : "Could not count" }, { status: 400 });
    }
}
