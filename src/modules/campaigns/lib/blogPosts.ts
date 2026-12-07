import "server-only";
// Posts read the server, not a counter's local copy: a post saved a moment ago is not there yet.
import { prismaAuthoritative as prisma } from "@/shared/lib/prisma/prismaClient";
import { BlogError, blogReady, postToBlog, removeFromBlog } from "@/modules/campaigns/lib/blog";
import { blogAutoBlock, channelHashtags, channelPost } from "@/modules/campaigns/lib/post";
import { COPY_SELECT, channelDue, claimPostFor, loadPost, recordShare } from "@/modules/campaigns/lib/postServer";

const BLOG = "BLOG";
const AUTO_NAME = "Auto (Blog)";

const POST_FOR_BLOG = {
    id: true,
    link: true,
    channels: true,
    ...COPY_SELECT,
    updatedAt: true,
    shares: { where: { channel: BLOG }, select: { id: true }, take: 1 },
} as const;

type BlogRow = { id: number; link: string | null } & Parameters<typeof channelPost>[0];

/** The post as the blog takes it: the Blog copy's text and photos, its own hashtags as tags. */
function blogCopy(post: BlogRow) {
    const cp = channelPost(post, BLOG);
    return { id: post.id, caption: cp.caption, link: post.link, hashtags: channelHashtags(post, BLOG), mediaType: cp.photos[0]?.type ?? null, photos: cp.photos };
}

/**
 * Publish one post on the blog and log the share. `again` replaces the
 * article it made before (same address). Claimed first (claimPostFor), so the
 * button racing the communications job sends it once. Throws BlogError with a readable reason.
 */
export async function sendPostToBlog(postId: number, by: { userId: number | null; name?: string }, again = false) {
    const post = await prisma.post.findUnique({ where: { id: postId }, select: POST_FOR_BLOG });
    if (!post) return null;
    await claimPostFor(post, BLOG, "the blog", again, (m) => new BlogError(m));
    const url = await postToBlog(blogCopy(post));
    return { post: await recordShare(postId, BLOG, by.userId, by.name), url };
}

/**
 * "Remove from blog": delete the post's article, forget its Blog shares and
 * switch Blog off for the post, so the communications job never puts it back.
 * A post that went only to the blog keeps the Blog tick and turns DRAFT
 * (a draft is never sent by itself). Tick Blog again to republish.
 */
export async function removePostFromBlog(postId: number) {
    const post = await prisma.post.findUnique({ where: { id: postId }, select: { channels: true, status: true, shares: { select: { channel: true } } } });
    if (!post) return null;
    await removeFromBlog(postId);
    const channels = post.channels.filter((c) => c !== BLOG);
    const shared = new Set(post.shares.filter((s) => s.channel !== BLOG).map((s) => s.channel));
    await prisma.$transaction([
        prisma.postShare.deleteMany({ where: { postId, channel: BLOG } }),
        prisma.post.update({
            where: { id: postId },
            data: channels.length
                ? { channels, ...(channels.every((c) => shared.has(c)) ? { status: "DONE" as const } : {}) }
                : { status: "DRAFT" as const },
        }),
    ]);
    return loadPost(postId);
}

export type BlogPostsResult = { sent: number; failed: { id: number; error: string }[]; skipped?: string };

/**
 * Scheduled posts whose Blog time has come and that are not on the blog yet —
 * sent by the communications job. One the blog cannot take as it is (no title
 * line, a video) is left for the "Post due" reminder.
 */
export async function runBlogPosts(now = new Date()): Promise<BlogPostsResult> {
    if (!(await blogReady())) return { sent: 0, failed: [], skipped: "Blog not connected" };
    const due = await prisma.post.findMany({
        where: { status: "SCHEDULED", scheduledAt: { lte: now }, channels: { has: BLOG }, shares: { none: { channel: BLOG } } },
        select: { ...POST_FOR_BLOG, createdById: true },
        orderBy: { scheduledAt: "asc" },
        take: 20,
    });
    const out: BlogPostsResult = { sent: 0, failed: [] };
    for (const p of due) {
        if (!channelDue(p, BLOG, now) || blogAutoBlock(blogCopy(p))) continue;
        try {
            await sendPostToBlog(p.id, { userId: p.createdById, name: AUTO_NAME });
            out.sent++;
        } catch (e) {
            out.failed.push({ id: p.id, error: (e as Error).message });
            // A refused token fails every post the same way — stop instead of hammering Sanity.
            if (e instanceof BlogError && /refused the token|not connected/.test(e.message)) break;
        }
    }
    return out;
}
