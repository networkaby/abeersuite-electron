import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, parseIdParam, validateRequest } from "@/shared/lib/api";
import { BlogError } from "@/modules/campaigns/lib/blog";
import { removePostFromBlog, sendPostToBlog } from "@/modules/campaigns/lib/blogPosts";
import { requirePostsPage } from "@/modules/campaigns/lib/campaignAccess";

/**
 * POST /api/campaigns/posts/:id/blog — { again? } — publish the post as an
 * article on the company site's blog now (Sanity), and log the share.
 * `again` replaces the article it made before.
 * DELETE — "Remove from blog": deletes the article and switches Blog off for the post.
 */

const schema = z.object({ again: z.boolean().optional() });

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
    const { user, response } = await requirePostsPage();
    if (response) return response;
    const { id, error: idError } = await parseIdParam(params);
    if (idError) return idError;
    const { data, error } = await validateRequest(req, schema);
    if (error) return error;

    try {
        const done = await sendPostToBlog(id, { userId: user.id }, data.again ?? false);
        return done ? NextResponse.json(done) : NextResponse.json({ error: "Post not found" }, { status: 404 });
    } catch (e) {
        if (e instanceof BlogError) return NextResponse.json({ error: e.message }, { status: 422 });
        return handleApiError(e, "Failed to publish on the blog");
    }
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
    const { response } = await requirePostsPage();
    if (response) return response;
    const { id, error: idError } = await parseIdParam(params);
    if (idError) return idError;

    try {
        const post = await removePostFromBlog(id);
        return post ? NextResponse.json({ post }) : NextResponse.json({ error: "Post not found" }, { status: 404 });
    } catch (e) {
        if (e instanceof BlogError) return NextResponse.json({ error: e.message }, { status: 422 });
        return handleApiError(e, "Failed to remove from the blog");
    }
}
