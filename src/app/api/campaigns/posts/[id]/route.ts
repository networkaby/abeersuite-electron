import { NextResponse } from "next/server";
// Posts read the server, not a counter's local copy: a post saved a moment ago is not there yet
// ("Post not found" on its photo upload), so it went out text-only.
import { prismaAuthoritative as prisma, prisma as prismaRouted } from "@/shared/lib/prisma/prismaClient";
import { handleApiError, parseIdParam, validateRequest } from "@/shared/lib/api";
import { postSchema } from "@/modules/campaigns/lib/post";
import { forgetPostFolder, loadPost } from "@/modules/campaigns/lib/postServer";
import { requirePostsPage } from "@/modules/campaigns/lib/campaignAccess";
import { takeDownPost } from "@/modules/campaigns/lib/postTakeDown";

/**
 * GET    /api/campaigns/posts/:id — one post, with its file links and shares.
 * PATCH  /api/campaigns/posts/:id — save changes. A done post can still be
 *        edited (staff fix a typo before sharing it again).
 * POST   /api/campaigns/posts/:id — schedule a timed draft as it stands. A new
 *        post is saved as a draft until its photos are in, then this, so no
 *        job can send it without them. Body `{ "to": "DRAFT" }` does the
 *        reverse: a scheduled post back to draft (Compose → Posts row button).
 * DELETE /api/campaigns/posts/:id — remove it with its share lines. The R2 file
 *        stays behind (a few MB, private), like a replaced chat attachment.
 *        `?platforms=1` first takes it down from Facebook / Instagram / Google
 *        / the blog (postTakeDown.ts); a refusal keeps the post → 502 with why.
 */

const notFound = () => NextResponse.json({ error: "Post not found" }, { status: 404 });

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
    const { response } = await requirePostsPage();
    if (response) return response;
    const { id, error: idError } = await parseIdParam(params);
    if (idError) return idError;
    // A plain screen read: the local copy on a counter; the editor waits for a new post to arrive.
    const row = await loadPost(id, prismaRouted);
    return row ? NextResponse.json(row) : notFound();
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
    const { response } = await requirePostsPage();
    if (response) return response;
    const { id, error: idError } = await parseIdParam(params);
    if (idError) return idError;

    const { data, error } = await validateRequest(req, postSchema);
    if (error) return error;

    try {
        // Saving a done post keeps it done; only a draft / scheduled one takes the new status.
        const current = await prisma.post.findUnique({ where: { id }, select: { status: true } });
        if (!current) return notFound();
        await prisma.post.update({ where: { id }, data: { ...data, status: current.status === "DONE" ? "DONE" : data.status } });
        return NextResponse.json(await loadPost(id));
    } catch (e) {
        return handleApiError(e, "Failed to save the post");
    }
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
    const { response } = await requirePostsPage();
    if (response) return response;
    const { id, error: idError } = await parseIdParam(params);
    if (idError) return idError;
    const body = (await req.json().catch(() => null)) as { to?: unknown } | null;

    try {
        if (body?.to === "DRAFT") {
            const { count } = await prisma.post.updateMany({ where: { id, status: "SCHEDULED" }, data: { status: "DRAFT" } });
            if (count === 0) return NextResponse.json({ error: "Only a scheduled post can go back to draft." }, { status: 400 });
            return NextResponse.json(await loadPost(id));
        }
        // Only a timed draft moves; the photos, variants and times stay exactly as saved.
        const { count } = await prisma.post.updateMany({ where: { id, status: "DRAFT", scheduledAt: { not: null } }, data: { status: "SCHEDULED" } });
        if (count === 0) return NextResponse.json({ error: "Only a draft with a time can be scheduled." }, { status: 400 });
        return NextResponse.json(await loadPost(id));
    } catch (e) {
        return handleApiError(e, "Failed to schedule the post");
    }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
    const { response } = await requirePostsPage();
    if (response) return response;
    const { id, error: idError } = await parseIdParam(params);
    if (idError) return idError;

    try {
        if (new URL(req.url).searchParams.get("platforms") === "1") {
            const out = await takeDownPost(id);
            if (!out) return notFound();
            if (!out.deleted) return NextResponse.json({ error: `Not deleted — ${out.failed.join("; ")}` }, { status: 502 });
            return new NextResponse(null, { status: 204 });
        }
        const { count } = await prisma.post.deleteMany({ where: { id } });
        if (count === 0) return notFound();
        forgetPostFolder(id);
        return new NextResponse(null, { status: 204 });
    } catch (e) {
        return handleApiError(e, "Failed to delete the post");
    }
}
