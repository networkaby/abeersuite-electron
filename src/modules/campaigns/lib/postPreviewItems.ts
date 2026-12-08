import { COMPANY_DETAILS } from "@/shared/lib/constants/companyDetails";
import type { PreviewItem } from "@/modules/campaigns/components/PostPreviews";
import { toLocalInput } from "@/modules/campaigns/lib/campaign";
import {
    CHANNEL_MEDIA,
    GOOGLE_BUTTONS,
    POST_CHANNELS,
    channelHashtags,
    channelText,
    postPhotos,
    variantOf,
    withHashtags,
    type PostRow,
} from "@/modules/campaigns/lib/post";

/** Channels whose sender posts every photo (feed grid, carousel, stories in order); the rest send the first. */
const SENDS_ALL = ["FACEBOOK", "FACEBOOK_STORY", "INSTAGRAM", "INSTAGRAM_STORY", "WA_CHANNEL", "WA_STATUS", "BLOG"];

/**
 * The Post preview items of a SAVED post (needs `photoLinks`, from GET
 * /api/campaigns/posts/:id) — for Compose → Posts, where a row is clicked to
 * see it. Same rules as the editor's live preview in PostPlatformCards, which
 * builds from the form being typed instead.
 */
export function postPreviewItems(post: PostRow): PreviewItem[] {
    const photos = postPhotos(post);
    const order = POST_CHANNELS.map((c) => c.value).filter((c) => post.channels.includes(c));
    return order.map((c) => {
        const copy = variantOf(post, c);
        const picked = copy?.photos ?? photos.slice(0, 1).map((f) => f.key);
        const media = picked.flatMap((k) => {
            const f = photos.find((x) => x.key === k);
            const u = f && post.photoLinks?.[k]?.url;
            return f && u ? [{ src: u, video: f.type.startsWith("video/") }] : [];
        });
        const usable = media.filter((m) => (m.video ? CHANNEL_MEDIA[c] !== "photo" : CHANNEL_MEDIA[c] !== "video"));
        const shown = SENDS_ALL.includes(c) ? usable : usable.slice(0, 1);
        const text = withHashtags(copy?.caption ?? post.caption, channelHashtags(post, c), c);
        return {
            channel: c,
            label: POST_CHANNELS.find((x) => x.value === c)?.label ?? c,
            src: shown[0]?.src ?? null,
            video: shown[0]?.video ?? false,
            count: shown.length || 1,
            srcs: shown.filter((m) => !m.video).map((m) => m.src),
            media: shown,
            background: copy?.background ?? null,
            text: channelText(c, text, post.link || null, COMPANY_DETAILS.sites.shop),
            time: toLocalInput(copy?.scheduledAt ?? post.scheduledAt),
            button: GOOGLE_BUTTONS.find((b) => b.value === post.googleButton)?.label ?? null,
        };
    });
}
