import "server-only";
import { prismaAuthoritative as prisma } from "@/shared/lib/prisma/prismaClient";
import { channelOf, takeDownHow } from "@/modules/campaigns/lib/post";
import { forgetPostFolder } from "@/modules/campaigns/lib/postServer";
import { graph, pageAccess } from "@/modules/campaigns/lib/facebookPage";
import { googleListingApi } from "@/modules/campaigns/lib/googleBusiness";
import { removeFromBlog } from "@/modules/campaigns/lib/blog";

/** Take one share down from its platform by the id kept when it went up. */
async function takeDownOne(postId: number, channel: string, remoteId: string | null) {
    if (channel === "BLOG") return removeFromBlog(postId);
    if (!remoteId) return;
    if (channel === "GOOGLE_BUSINESS") {
        // Kept as "accounts/…/locations/…/localPosts/X"; the account part can go
        // stale, so delete through the listing as it is now.
        await googleListingApi(`/localPosts/${remoteId.split("/").pop()}`, { method: "DELETE" });
        return;
    }
    // Facebook post / reel and Instagram media: the page token deletes either.
    const { token } = await pageAccess();
    await graph(`/${remoteId}`, { method: "DELETE", params: { access_token: token } });
}

/**
 * Delete a post from every platform the app can reach, then our record.
 * Stories and WhatsApp are left (they expire / are by hand — the screen says
 * so before asking). If any platform refuses, the post and its shares stay —
 * the ones already taken down drop their share line, so a retry skips them —
 * and the reasons come back.
 */
export async function takeDownPost(postId: number): Promise<{ deleted: boolean; failed: string[] } | null> {
    const post = await prisma.post.findUnique({ where: { id: postId }, select: { shares: { select: { id: true, channel: true, remoteId: true } } } });
    if (!post) return null;
    const failed: string[] = [];
    // One take-down per platform item (the same channel can be shared twice).
    for (const s of post.shares.filter((x) => takeDownHow(x) === "app")) {
        try {
            await takeDownOne(postId, s.channel, s.remoteId);
            await prisma.postShare.deleteMany({ where: { id: s.id } });
        } catch (e) {
            failed.push(`${channelOf(s.channel)?.label ?? s.channel}: ${(e as Error).message}`);
        }
    }
    if (failed.length) return { deleted: false, failed };
    await prisma.post.deleteMany({ where: { id: postId } });
    forgetPostFolder(postId);
    return { deleted: true, failed };
}
