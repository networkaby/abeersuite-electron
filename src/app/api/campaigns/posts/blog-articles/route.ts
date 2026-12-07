import { NextResponse } from "next/server";
import { handleApiError } from "@/shared/lib/api";
import { BlogError, listBlogArticles } from "@/modules/campaigns/lib/blog";
import { requirePostsPage } from "@/modules/campaigns/lib/campaignAccess";

/**
 * GET /api/campaigns/posts/blog-articles — the published blog articles a post
 * can share (newest first), for "From a blog post". Sanity is asked at most
 * once per 5 minutes (blog.ts); the composer reads this once per page.
 */
export async function GET() {
    const { response } = await requirePostsPage();
    if (response) return response;
    try {
        return NextResponse.json({ articles: await listBlogArticles() });
    } catch (e) {
        if (e instanceof BlogError) return NextResponse.json({ error: e.message }, { status: 422 });
        return handleApiError(e, "Failed to load the blog articles");
    }
}
