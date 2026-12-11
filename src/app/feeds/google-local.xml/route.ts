import { NextResponse } from "next/server";
import { ensureFeeds, feedFileLink } from "@/modules/campaigns/lib/productFeed";

// GET /feeds/google-local.xml — the shop's in-store stock for Merchant Center's
// Free local listings (store code + id + in stock or not). Built in the same
// once-a-day rebuild as /feeds/google.xml (productFeed.ts); then a redirect to
// the stored file. 503 while the Business Profile has no store code.
export const dynamic = "force-dynamic";

export async function GET() {
    try {
        const state = await ensureFeeds();
        if (!state.storeCode) {
            return NextResponse.json({ error: state.localProblem || "The in-store feed is not built yet." }, { status: 503 });
        }
        return NextResponse.redirect(feedFileLink("googleLocal"), { status: 302, headers: { "Cache-Control": "no-store" } });
    } catch (e) {
        console.error("[feed] google-local", e);
        return NextResponse.json({ error: "The in-store feed is not available right now." }, { status: 503 });
    }
}
