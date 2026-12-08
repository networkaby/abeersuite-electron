import { NextResponse } from "next/server";
import { requireNewsletterPage } from "@/modules/campaigns/lib/campaignAccess";
import { countNewsletter } from "@/modules/campaigns/lib/newsletterServer";

/** GET /api/campaigns/newsletter/count?audienceId= — who a newsletter would reach now, less unsubscribed. */
export async function GET(req: Request) {
    const { response } = await requireNewsletterPage();
    if (response) return response;
    const audienceId = Number(new URL(req.url).searchParams.get("audienceId")) || null;
    try {
        return NextResponse.json(await countNewsletter(audienceId));
    } catch (e) {
        return NextResponse.json({ error: e instanceof Error ? e.message : "Could not count" }, { status: 400 });
    }
}
