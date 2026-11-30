import "server-only";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { GOOGLE_LINK_ID, GoogleError, googleListingApi, googleReady, noteGoogleError } from "@/modules/campaigns/lib/googleBusiness";

/**
 * Google reviews of the shop's listing — copied into Review by the
 * communications job (and Refresh on CRM → Reviews), replied to from there.
 * Same Google connection and scope (business.manage) as posting.
 */

export const GOOGLE = "GOOGLE";

const STARS: Record<string, number> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };
// Each page is 50; 10 pages is far beyond a shop's new reviews between two runs.
const MAX_PAGES = 10;

type GoogleReview = {
    name: string;
    reviewer?: { displayName?: string; profilePhotoUrl?: string; isAnonymous?: boolean };
    starRating?: string;
    comment?: string;
    createTime: string;
    updateTime: string;
    reviewReply?: { comment?: string; updateTime?: string };
};

export type GoogleReviewsResult = { saved: number; skipped?: string };

/**
 * Google's own id of a review — the last part of its name
 * ("accounts/A/locations/L/reviews/R" → "R"). The account part of a saved
 * name can go stale (the listing's account moves), the review id does not,
 * so every call and every match goes by this.
 */
const REFRESH_PROBLEM = "Reviews refresh:";

const reviewIdOf = (name: string) => name.slice(name.lastIndexOf("/") + 1);

/**
 * Pull reviews changed since the newest one we hold, newest first, and save
 * them. A first run takes the last MAX_PAGES × 50. Safe to repeat.
 */
export async function syncGoogleReviews(): Promise<GoogleReviewsResult> {
    if (!(await googleReady())) return { saved: 0, skipped: "Google Business Profile not connected or no listing picked" };
    try {
        const saved = await pullGoogleReviews();
        // Clears only its own earlier problem — a posting problem stays until a post goes through.
        await prisma.googleBusinessLink
            .updateMany({ where: { id: GOOGLE_LINK_ID, lastError: { startsWith: REFRESH_PROBLEM } }, data: { lastError: null } })
            .catch(() => undefined);
        return { saved };
    } catch (e) {
        // Kept on the link, so the Reviews and Channels pages show it, not only the toast.
        if (e instanceof GoogleError) await noteGoogleError(`${REFRESH_PROBLEM} ${e.message}`);
        throw e;
    }
}

async function pullGoogleReviews(): Promise<number> {
    const newest = await prisma.review.findFirst({ where: { platform: GOOGLE }, orderBy: { sourceUpdatedAt: "desc" }, select: { sourceUpdatedAt: true } });
    const since = newest?.sourceUpdatedAt.getTime() ?? 0;

    let saved = 0;
    let pageToken: string | undefined;
    for (let page = 0; page < MAX_PAGES; page++) {
        const q = new URLSearchParams({ pageSize: "50", orderBy: "updateTime desc", ...(pageToken ? { pageToken } : {}) });
        const res = await googleListingApi<{ reviews?: GoogleReview[]; nextPageToken?: string }>(`/reviews?${q}`);
        const fresh = (res.reviews ?? []).filter((r) => new Date(r.updateTime).getTime() > since);
        for (const r of fresh) {
            const data = {
                reviewerName: r.reviewer?.isAnonymous ? null : r.reviewer?.displayName ?? null,
                reviewerPhoto: r.reviewer?.profilePhotoUrl ?? null,
                stars: r.starRating ? STARS[r.starRating] ?? null : null,
                comment: r.comment ?? null,
                reviewedAt: new Date(r.createTime),
                sourceUpdatedAt: new Date(r.updateTime),
                replyText: r.reviewReply?.comment ?? null,
                repliedAt: r.reviewReply?.updateTime ? new Date(r.reviewReply.updateTime) : null,
            };
            // repliedByName stays: Google does not say who replied, only we know.
            // Matched by review id: a row saved under the listing's old account is the
            // same review, and takes the current name instead of becoming a second row.
            const held = await prisma.review.findFirst({
                where: { platform: GOOGLE, externalId: { endsWith: `/reviews/${reviewIdOf(r.name)}` } },
                select: { id: true },
            });
            const update = { externalId: r.name, ...data, ...(data.replyText ? {} : { repliedByName: null }) };
            if (held) await prisma.review.update({ where: { id: held.id }, data: update });
            else await prisma.review.create({ data: { platform: GOOGLE, ...update } });
            saved++;
        }
        // Sorted newest-changed first: once a page has old ones, the rest are old too.
        if (fresh.length < (res.reviews?.length ?? 0) || !res.nextPageToken) break;
        pageToken = res.nextPageToken;
    }
    return saved;
}

/** Put (or change) the shop's public reply on a Google review. */
export async function replyGoogleReview(reviewId: number, comment: string, byName: string | null) {
    const review = await prisma.review.findUnique({ where: { id: reviewId }, select: { platform: true, externalId: true } });
    if (!review) return null;
    if (review.platform !== GOOGLE) throw new GoogleError("Replying is only wired for Google reviews.");
    const made = await googleListingApi<{ comment?: string; updateTime?: string }>(`/reviews/${reviewIdOf(review.externalId)}/reply`, {
        method: "PUT",
        body: JSON.stringify({ comment }),
    });
    return prisma.review.update({
        where: { id: reviewId },
        data: {
            replyText: made.comment ?? comment,
            repliedAt: made.updateTime ? new Date(made.updateTime) : new Date(),
            repliedByName: byName,
            draftText: null,
            draftByName: null,
            draftedAt: null,
        },
    });
}

/** Take the shop's reply off a Google review. */
export async function deleteGoogleReviewReply(reviewId: number) {
    const review = await prisma.review.findUnique({ where: { id: reviewId }, select: { platform: true, externalId: true } });
    if (!review) return null;
    if (review.platform !== GOOGLE) throw new GoogleError("Replying is only wired for Google reviews.");
    await googleListingApi(`/reviews/${reviewIdOf(review.externalId)}/reply`, { method: "DELETE" });
    return prisma.review.update({ where: { id: reviewId }, data: { replyText: null, repliedAt: null, repliedByName: null } });
}

/** Keep a reply for staff to check (an agent's draft). Replaces any earlier draft. */
export function saveReviewDraft(reviewId: number, text: string | null, byName: string | null) {
    return prisma.review.update({
        where: { id: reviewId },
        data: text ? { draftText: text, draftByName: byName, draftedAt: new Date() } : { draftText: null, draftByName: null, draftedAt: null },
    });
}
