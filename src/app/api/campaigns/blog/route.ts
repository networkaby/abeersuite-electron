import { NextResponse } from "next/server";
import { handleApiError } from "@/shared/lib/api";
import { blogStatus } from "@/modules/campaigns/lib/blog";
import { requireBlogStatus } from "@/modules/campaigns/lib/campaignAccess";

/**
 * GET /api/campaigns/blog — is the company blog set up (Campaigns → Channels,
 * and the Post to Blog button)? Which keys are there, never the token itself.
 */
export async function GET() {
    const { response } = await requireBlogStatus();
    if (response) return response;
    try {
        return NextResponse.json(await blogStatus());
    } catch (e) {
        return handleApiError(e, "Failed to read the blog setup");
    }
}
