import { NextResponse } from "next/server";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { handleApiError } from "@/shared/lib/api";
import { incomingSettings, requireIncomingKey } from "@/modules/incoming/lib/incomingApi";
import { socialPostMode } from "@/modules/incoming/lib/incomingCatalog";
import { CHANNEL_MEDIA, CHANNEL_SPECS, GOOGLE_BUTTONS, HASHTAG_BEST, GOOGLE_POST_TYPES, POST_CHANNELS, POST_SELECT, newPostSchema } from "@/modules/campaigns/lib/post";
import { copyBlogCover, copyProductPhoto, loadPost, withMediaLinks } from "@/modules/campaigns/lib/postServer";
import { AGENT_NAME, agentStatus, readAgentPost } from "@/modules/campaigns/lib/agentPosts";
import { listBlogArticles } from "@/modules/campaigns/lib/blog";

/**
 * GET  /api/agent/posts — for Claude (x-api-key = the Claude — Social posts key on
 *      Settings → Incoming API): the post mode set there, every channel's
 *      limits and best photo shape, and the queue (drafts and scheduled,
 *      soonest first, then the last 20 done) so it plans around it. How to
 *      write a post lives in the social-post skill, not here.
 * POST /api/agent/posts — make a post. Body as the office editor's:
 *      { caption, channels[], scheduledAt?, link?, googleType?, googleButton?,
 *        variants?: { CHANNEL: { caption?, scheduledAt?, photos? } }, status?,
 *        fromProductId? | fromBlogSlug? } — times are ISO with offset (+05:30). In Draft mode it
 *      is kept as a draft whatever the times say. Photos go on next, through
 *      ./{id}/photos. Answer: the post, `mode`, `photoNote` when a product photo / cover was skipped.
 *      GET also lists the blog's latest articles (`blogArticles`) a post may share.
 */

export async function GET(req: Request) {
    if (!(await requireIncomingKey(req, "SOCIAL_POST"))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    try {
        const [open, done, settings, blogArticles] = await Promise.all([
            prisma.post.findMany({ where: { status: { not: "DONE" } }, select: POST_SELECT, orderBy: [{ scheduledAt: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }], take: 100 }),
            prisma.post.findMany({ where: { status: "DONE" }, select: POST_SELECT, orderBy: { updatedAt: "desc" }, take: 20 }),
            incomingSettings("SOCIAL_POST"),
            // Not set up, or the blog unreachable: no articles, never a failed GET.
            listBlogArticles().then((a) => a.slice(0, 20)).catch(() => []),
        ]);
        const mode = socialPostMode(settings);
        return NextResponse.json({
            mode,
            note:
                (mode === "DRAFT" ? "Draft mode: your posts wait for staff to schedule." : "Schedule mode: a timed post goes out by itself; send status DRAFT to keep one for staff.") +
                " Change or delete only your own posts, before any channel has them.",
            // Everything the agent needs to shape a post per channel, from the same lists the office editor uses.
            channels: POST_CHANNELS.filter((c) => c.ready).map((c) => ({
                value: c.value,
                label: c.label,
                postsByItself: c.mode === "AUTO" || c.value === "GOOGLE_BUSINESS",
                media: CHANNEL_MEDIA[c.value] ?? "any",
                hashtagsBest: HASHTAG_BEST[c.value] ?? null,
                howItGoes: c.hint,
                ...CHANNEL_SPECS[c.value],
            })),
            googleNote: "Only an UPDATE with a JPG / PNG photo (or none) posts to Google by itself; an OFFER or EVENT is shared by hand by staff.",
            googleTypes: GOOGLE_POST_TYPES.map((t) => t.value),
            googleButtons: GOOGLE_BUTTONS.map((b) => b.value),
            blogNote: "To share a blog article: link = its url, fromBlogSlug = its slug (its cover becomes the photo), and leave BLOG off. On BLOG the first line is the article's title.",
            blogArticles,
            posts: [...open, ...done].map((p) => ({ ...withMediaLinks(p), mine: p.createdByName === AGENT_NAME })),
        });
    } catch (e) {
        return handleApiError(e, "Failed to load the posts");
    }
}

export async function POST(req: Request) {
    if (!(await requireIncomingKey(req, "SOCIAL_POST"))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    const { data, asked, error } = await readAgentPost(req, newPostSchema);
    if (error) return error;
    const { fromProductId, fromBlogSlug, ...fields } = data;
    try {
        const mode = socialPostMode(await incomingSettings("SOCIAL_POST"));
        const row = await prisma.post.create({
            data: { ...fields, status: agentStatus(mode, fields.status as "DRAFT" | "SCHEDULED", asked), createdById: null, createdByName: AGENT_NAME },
            select: { id: true },
        });
        const photoNote = fromProductId ? await copyProductPhoto(row.id, fromProductId) : fromBlogSlug ? await copyBlogCover(row.id, fromBlogSlug) : null;
        return NextResponse.json({ mode, photoNote, post: await loadPost(row.id) });
    } catch (e) {
        return handleApiError(e, "Failed to save the post");
    }
}
