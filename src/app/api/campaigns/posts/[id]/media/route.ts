import { NextResponse } from "next/server";
import { z } from "zod";
// Posts read the server, not a counter's local copy: a post saved a moment ago is not there yet
// ("Post not found" on its photo upload), so it went out text-only.
import { prismaAuthoritative as prisma } from "@/shared/lib/prisma/prismaClient";
import { handleApiError, parseIdParam, validateRequest } from "@/shared/lib/api";
import { checkPostMedia, variantEmpty, type PostPhoto, type PostVariants } from "@/modules/campaigns/lib/post";
import { forgetPostFiles, loadPost, postMediaPrefix, postMediaResponse, postUsesFile } from "@/modules/campaigns/lib/postServer";
import { EXTRA_MEDIA_MAX as EXTRA_MAX, giveChannelPhoto, originalsOf } from "@/modules/campaigns/lib/postPhotoFit";
import { requirePostsPage } from "@/modules/campaigns/lib/campaignAccess";

/**
 * GET    /api/campaigns/posts/:id/media — the file itself, from our own site. A
 *        phone's share sheet needs the bytes, and the R2 bucket's CORS lets a
 *        page show a signed link but not read it from script. Only Share calls it.
 *        `?key=` picks one of the post's photos; none = the main one.
 * PUT    /api/campaigns/posts/:id/media — attach the file the browser just
 *        uploaded (via ./upload-url): as the main photo, or `extra` adds it to
 *        the photos channel copies can pick from; `channel` (a platform card's
 *        own upload) also makes it that channel's photo.
 * PATCH  /api/campaigns/posts/:id/media { main: key } — make one of the post's
 *        other photos the main one; the old main joins the others, first.
 *        Every channel that follows the main photo gets the new one.
 * DELETE /api/campaigns/posts/:id/media — take the main file off, or `?key=`
 *        one extra photo. The R2 object stays.
 */

const schema = z.object({
    key: z.string().trim().min(1).max(300),
    type: z.string().trim().min(1).max(100),
    name: z.string().trim().min(1).max(200),
    size: z.number().int().positive(),
    extra: z.boolean().optional(),
    channel: z.string().min(1).max(40).optional(),
});


const notFound = () => NextResponse.json({ error: "Post not found" }, { status: 404 });

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
    const { response } = await requirePostsPage();
    if (response) return response;
    const { id, error: idError } = await parseIdParam(params);
    if (idError) return idError;

    return postMediaResponse(id, new URL(req.url).searchParams.get("key"));
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
    const { response } = await requirePostsPage();
    if (response) return response;
    const { id, error: idError } = await parseIdParam(params);
    if (idError) return idError;

    const { data, error } = await validateRequest(req, schema);
    if (error) return error;
    if (!data.key.startsWith(postMediaPrefix(id))) return NextResponse.json({ error: "That file does not belong to this post." }, { status: 400 });
    const bad = checkPostMedia(data.type, data.size);
    if (bad) return NextResponse.json({ error: bad }, { status: 400 });

    try {
        const { extra, channel, ...file } = data;
        if (channel) {
            const row = await prisma.post.findUnique({ where: { id }, select: { extraMedia: true, mediaKey: true } });
            if (!row) return notFound();
            const list = row.extraMedia as PostPhoto[];
            // With no main photo yet, the card's photo becomes the main one too.
            if (!row.mediaKey) {
                await prisma.post.update({ where: { id }, data: { mediaKey: file.key, mediaType: file.type, mediaName: file.name, mediaSize: file.size } });
            } else {
                if (originalsOf(list).length >= EXTRA_MAX) return NextResponse.json({ error: `A post holds ${EXTRA_MAX + 1} photos at most.` }, { status: 400 });
                await prisma.post.update({ where: { id }, data: { extraMedia: [...list, file] } });
            }
            await giveChannelPhoto(id, channel, file.key);
            return NextResponse.json(await loadPost(id));
        }
        if (extra) {
            const row = await prisma.post.findUnique({ where: { id }, select: { extraMedia: true } });
            if (!row) return notFound();
            const list = row.extraMedia as PostPhoto[];
            if (originalsOf(list).length >= EXTRA_MAX) return NextResponse.json({ error: `A post holds ${EXTRA_MAX + 1} photos at most.` }, { status: 400 });
            await prisma.post.update({ where: { id }, data: { extraMedia: [...list, file] } });
            return NextResponse.json(await loadPost(id));
        }
        const { count } = await prisma.post.updateMany({
            where: { id },
            data: { mediaKey: file.key, mediaType: file.type, mediaName: file.name, mediaSize: file.size },
        });
        if (count === 0) return notFound();
        return NextResponse.json(await loadPost(id));
    } catch (e) {
        return handleApiError(e, "Failed to attach the file");
    }
}

const mainSchema = z.object({ main: z.string().trim().min(1).max(300) });

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
    const { response } = await requirePostsPage();
    if (response) return response;
    const { id, error: idError } = await parseIdParam(params);
    if (idError) return idError;
    const { data, error } = await validateRequest(req, mainSchema);
    if (error) return error;

    try {
        const row = await prisma.post.findUnique({ where: { id }, select: { mediaKey: true, mediaType: true, mediaName: true, mediaSize: true, extraMedia: true, variants: true } });
        if (!row) return notFound();
        if (row.mediaKey === data.main) return NextResponse.json(await loadPost(id));
        const extras = row.extraMedia as PostPhoto[];
        const next = extras.find((f) => f.key === data.main);
        if (!next) return NextResponse.json({ error: "That photo is not on this post." }, { status: 400 });
        const oldMain: PostPhoto[] = row.mediaKey
            ? [{ key: row.mediaKey, type: row.mediaType ?? "", name: row.mediaName ?? "photo", size: row.mediaSize ?? 0 }]
            : [];
        // A channel left on a Fit copy of the old main ("phone-4x5.jpg") follows the new main again.
        const base = (row.mediaName ?? "").replace(/\.[^.]+$/, "").slice(0, 40); // as postPhotoFit names them
        const fitOfOld = new Set(extras.filter((f) => f.from === row.mediaKey || (base && f.name.startsWith(`${base}-`) && /^\d+x\d+\.jpg$/.test(f.name.slice(base.length + 1)))).map((f) => f.key));
        const variants = { ...((row.variants ?? {}) as PostVariants) };
        for (const [c, v] of Object.entries(variants)) {
            if (!v?.photos || !v.photos.every((k) => fitOfOld.has(k))) continue;
            const left = { ...v, photos: null };
            if (variantEmpty(left)) delete variants[c];
            else variants[c] = left;
        }
        await prisma.post.update({
            where: { id },
            data: {
                mediaKey: next.key, mediaType: next.type, mediaName: next.name, mediaSize: next.size,
                extraMedia: [...oldMain, ...extras.filter((f) => f.key !== next.key)],
                variants,
            },
        });
        return NextResponse.json(await loadPost(id));
    } catch (e) {
        return handleApiError(e, "Failed to change the main photo");
    }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
    const { response } = await requirePostsPage();
    if (response) return response;
    const { id, error: idError } = await parseIdParam(params);
    if (idError) return idError;

    try {
        const key = new URL(req.url).searchParams.get("key");
        if (key) {
            const row = await prisma.post.findUnique({ where: { id }, select: { extraMedia: true } });
            if (!row) return notFound();
            await prisma.post.update({ where: { id }, data: { extraMedia: (row.extraMedia as PostPhoto[]).filter((f) => f.key !== key) } });
            const left = await loadPost(id);
            if (!postUsesFile(left, key)) forgetPostFiles([key]);
            return NextResponse.json(left);
        }
        const main = await prisma.post.findUnique({ where: { id }, select: { mediaKey: true } });
        if (!main) return notFound();
        await prisma.post.update({
            where: { id },
            data: { mediaKey: null, mediaType: null, mediaName: null, mediaSize: null },
        });
        const left = await loadPost(id);
        if (main.mediaKey && !postUsesFile(left, main.mediaKey)) forgetPostFiles([main.mediaKey]);
        return NextResponse.json(left);
    } catch (e) {
        return handleApiError(e, "Failed to remove the file");
    }
}
