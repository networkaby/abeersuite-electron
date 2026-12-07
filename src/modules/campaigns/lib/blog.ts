import "server-only";
import { COMPANY_DETAILS } from "@/shared/lib/constants/companyDetails";
import { appSetting } from "@/shared/lib/settings/appSettings.server";
import { mediaLink } from "@/modules/message/lib/customerMessages";
import { blogAutoBlock, blogParts, channelText, type BlogArticle, type PostPhoto } from "@/modules/campaigns/lib/post";

/**
 * The company site's blog (networkservice.in/blog) as a Campaigns channel
 * (owner, 2026-12-07). The blog lives in Sanity, edited in the company site's
 * /studio; this talks to Sanity's HTTP API directly — no SDK:
 *   • reads the published articles for "From a blog post" (public dataset, no
 *     token; cached 5 minutes, so the picker costs Sanity one read per 5 min);
 *   • writes a post as an article (BLOG channel) with SANITY_API_WRITE_TOKEN,
 *     its photos uploaded as Sanity image assets.
 * The keys come from Settings → App Settings, else .env (appSetting).
 * The company site re-reads its articles every 60 s, so a new one shows within a minute.
 */

const API_VERSION = "v2024-10-01";
/** How long the article list is reused before Sanity is asked again. */
const ARTICLES_TTL_SEC = 300;

export class BlogError extends Error {}

async function config() {
    const projectId = (await appSetting("SANITY_PROJECT_ID"))?.trim() || "";
    const dataset = (await appSetting("SANITY_DATASET"))?.trim() || "production";
    const token = (await appSetting("SANITY_API_WRITE_TOKEN"))?.trim() || "";
    return { projectId, dataset, token };
}

/** The blog's address on the company site, and one article's. */
export const BLOG_URL = `${COMPANY_DETAILS.sites.company}/blog`;
const articleUrl = (slug: string) => `${BLOG_URL}/${slug}`;

/** What Campaigns → Channels and the Post to Blog button need to know. Never the token. */
export async function blogStatus() {
    const c = await config();
    return {
        /** Posts can go up by themselves. */
        ready: !!(c.projectId && c.token),
        /** Articles can be listed ("From a blog post"). */
        canList: !!c.projectId,
        projectSet: !!c.projectId,
        tokenSet: !!c.token,
        dataset: c.dataset,
        blogUrl: BLOG_URL,
        studioUrl: `${COMPANY_DETAILS.sites.company}/studio`,
    };
}

export const blogReady = async () => (await blogStatus()).ready;

/** Sanity's own error text, cut short, for staff to read. */
async function sanityError(res: Response, what: string): Promise<BlogError> {
    let detail = "";
    try {
        const body = (await res.json()) as { message?: string; error?: { description?: string } | string };
        detail = (typeof body.error === "object" ? body.error?.description : body.error) ?? body.message ?? "";
    } catch {
        /* not JSON */
    }
    if (res.status === 401 || res.status === 403) return new BlogError(`The blog refused the token (${res.status}) — check the Sanity write token on Settings → App Settings (Editor rights).`);
    return new BlogError(`${what} failed (${res.status})${detail ? `: ${detail.slice(0, 200)}` : ""}`);
}

type ArticleRow = { slug: string; title: string; description: string | null; publishedAt: string; imageUrl: string | null };

const ARTICLES_QUERY = `*[_type == "post" && defined(slug.current) && !(_id in path("drafts.**"))] | order(publishedAt desc)[0...100]{
  "slug": slug.current, title, description, publishedAt, "imageUrl": coalesce(ogImage, coverImage).asset->url
}`;

/**
 * The published articles, newest first (100 at most), for "From a blog post".
 * Read from Sanity's CDN and cached ARTICLES_TTL_SEC by Next's fetch cache.
 */
export async function listBlogArticles(): Promise<BlogArticle[]> {
    const c = await config();
    if (!c.projectId) throw new BlogError("The blog is not set up — add the Sanity project ID on Settings → App Settings.");
    const url = `https://${c.projectId}.apicdn.sanity.io/${API_VERSION}/data/query/${c.dataset}?query=${encodeURIComponent(ARTICLES_QUERY)}`;
    const res = await fetch(url, { next: { revalidate: ARTICLES_TTL_SEC, tags: ["blog-articles"] } });
    if (!res.ok) throw await sanityError(res, "Reading the blog");
    const rows = ((await res.json()) as { result?: ArticleRow[] }).result ?? [];
    return rows.map((r) => ({
        slug: r.slug,
        title: r.title,
        summary: r.description ?? "",
        publishedAt: r.publishedAt,
        url: articleUrl(r.slug),
        // Sanity's image pipeline: the share-card shape, as a JPG every channel takes.
        imageUrl: r.imageUrl ? `${r.imageUrl}?w=1200&h=630&fit=crop&fm=jpg&q=85` : null,
    }));
}

/** One article from the list (for its cover), or null. */
export async function blogArticle(slug: string): Promise<BlogArticle | null> {
    return (await listBlogArticles()).find((a) => a.slug === slug) ?? null;
}

// ── Writing an article ───────────────────────────────────────────────────────

const apiBase = (c: Awaited<ReturnType<typeof config>>) => `https://${c.projectId}.api.sanity.io/${API_VERSION}`;

async function sanityFetch<T>(c: Awaited<ReturnType<typeof config>>, path: string, init: RequestInit, what: string): Promise<T> {
    let res: Response;
    try {
        res = await fetch(`${apiBase(c)}${path}`, { ...init, headers: { ...init.headers, Authorization: `Bearer ${c.token}` }, cache: "no-store" });
    } catch {
        throw new BlogError(`${what} failed — the blog could not be reached. Try again.`);
    }
    if (!res.ok) throw await sanityError(res, what);
    return (await res.json()) as T;
}

/** A Sanity key for an array item: short, unique within the article. */
const key = (i: number, kind: string) => `${kind}${i.toString(36)}`;

const isUrl = (s: string) => /^https?:\/\/\S+$/.test(s);
const BULLET = /^\s*[-•*]\s+/;

type Block = Record<string, unknown>;

/**
 * The article body as Portable Text: one block per paragraph, line breaks kept
 * (the site's renderer turns them into <br>), a paragraph that is only an
 * address becomes a link, and a paragraph whose every line starts "- " / "• "
 * becomes a bullet list.
 */
function bodyBlocks(paragraphs: string[]): Block[] {
    const out: Block[] = [];
    const block = (text: string, extra: Block = {}, href?: string): Block => {
        const i = out.length;
        return {
            _type: "block",
            _key: key(i, "b"),
            style: "normal",
            markDefs: href ? [{ _type: "link", _key: key(i, "l"), href }] : [],
            children: [{ _type: "span", _key: key(i, "s"), text, marks: href ? [key(i, "l")] : [] }],
            ...extra,
        };
    };
    for (const p of paragraphs) {
        const lines = p.split("\n").map((l) => l.trim()).filter(Boolean);
        if (lines.length > 1 && lines.every((l) => BULLET.test(l))) {
            for (const l of lines) out.push(block(l.replace(BULLET, ""), { listItem: "bullet", level: 1 }));
        } else if (isUrl(p)) {
            out.push(block(p, {}, p));
        } else {
            out.push(block(lines.join("\n")));
        }
    }
    return out;
}

/** A readable, unique-enough address for the article: the title in lower case, words joined by "-". */
const slugOf = (title: string) =>
    title
        .toLowerCase()
        .normalize("NFKD")
        .replace(/[^\w\s-]/g, "")
        .trim()
        .replace(/[\s_-]+/g, "-")
        .slice(0, 90)
        .replace(/-+$/, "") || "post";

/** Copies one of the post's photos (private R2) into Sanity as an image asset; its id. */
async function uploadPhoto(c: Awaited<ReturnType<typeof config>>, f: PostPhoto): Promise<string> {
    const link = mediaLink(f.key);
    if (!link) throw new BlogError("File storage (R2) is not set up on this server, so the photos cannot be copied to the blog.");
    const file = await fetch(link);
    if (!file.ok) throw new BlogError(`Could not read the photo ${f.name} (${file.status}).`);
    const made = await sanityFetch<{ document?: { _id?: string } }>(
        c,
        `/assets/images/${c.dataset}?filename=${encodeURIComponent(f.name)}`,
        { method: "POST", headers: { "Content-Type": f.type || "image/jpeg" }, body: await file.arrayBuffer() },
        "Uploading a photo to the blog",
    );
    const id = made.document?._id;
    if (!id) throw new BlogError("The blog took the photo but gave no id back.");
    return id;
}

type BlogCopy = {
    id: number;
    caption: string;
    link: string | null;
    hashtags: string | null;
    mediaType: string | null;
    photos: PostPhoto[];
};

/**
 * Publish one post as a blog article and return its address. The article's id
 * is fixed per post ("abeersuite-post-<id>"), so Post again replaces the same
 * article — its address and first published date kept — instead of adding a second.
 */
export async function postToBlog(p: BlogCopy): Promise<string> {
    const c = await config();
    if (!c.projectId || !c.token) throw new BlogError("The blog is not connected — add the Sanity project ID and write token on Settings → App Settings.");
    const block = blogAutoBlock(p);
    if (block) throw new BlogError(block);

    const text = channelText("BLOG", p.caption, p.link, COMPANY_DETAILS.sites.shop);
    const { title, summary, paragraphs } = blogParts(text);
    const docId = `abeersuite-post-${p.id}`;

    // The same article again keeps its address and date; a new one takes a free address.
    const q = `{"mine": *[_id == $id][0]{"slug": slug.current, publishedAt}, "taken": count(*[_type == "post" && slug.current == $slug && _id != $id && !(_id in path("drafts.**"))])}`;
    const wanted = slugOf(title);
    const found = await sanityFetch<{ result?: { mine: { slug: string; publishedAt: string } | null; taken: number } }>(
        c,
        `/data/query/${c.dataset}?query=${encodeURIComponent(q)}&$id=${encodeURIComponent(JSON.stringify(docId))}&$slug=${encodeURIComponent(JSON.stringify(wanted))}`,
        { method: "GET" },
        "Reading the blog",
    );
    const mine = found.result?.mine ?? null;
    const slug = mine?.slug ?? (found.result?.taken ? `${wanted}-${p.id}` : wanted);

    const assets: string[] = [];
    for (const f of p.photos) assets.push(await uploadPhoto(c, f));
    const image = (ref: string, i: number, alt: string) => ({ _type: "image", _key: key(i, "i"), asset: { _type: "reference", _ref: ref }, alt });
    const [cover, ...more] = assets;

    const doc = {
        _id: docId,
        _type: "post",
        title,
        slug: { _type: "slug", current: slug },
        publishedAt: mine?.publishedAt ?? new Date().toISOString(),
        description: summary,
        ...(cover ? { coverImage: { _type: "image", asset: { _type: "reference", _ref: cover }, alt: title } } : {}),
        tags: (p.hashtags ?? "")
            .split(/\s+/)
            .map((t) => t.replace(/^#/, "").trim())
            .filter(Boolean)
            .slice(0, 10),
        // The site prints the description under the title, so a first paragraph that went into it whole is not repeated.
        body: [...bodyBlocks(paragraphs[0] === summary ? paragraphs.slice(1) : paragraphs), ...more.map((ref, i) => image(ref, i, title))],
    };
    await sanityFetch(c, `/data/mutate/${c.dataset}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mutations: [{ createOrReplace: doc }] }) }, "Publishing on the blog");
    return articleUrl(slug);
}

/**
 * Take a post's article off the blog: the published article and any unpublished
 * Studio edit of it. Sanity takes a delete of a missing id quietly, so this is
 * safe when the article was already deleted in Studio. Its photos stay in
 * Sanity's media library.
 */
export async function removeFromBlog(postId: number): Promise<void> {
    const c = await config();
    if (!c.projectId || !c.token) throw new BlogError("The blog is not connected — add the Sanity project ID and write token on Settings → App Settings.");
    const id = `abeersuite-post-${postId}`;
    await sanityFetch(
        c,
        `/data/mutate/${c.dataset}`,
        { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mutations: [{ delete: { id } }, { delete: { id: `drafts.${id}` } }] }) },
        "Removing from the blog",
    );
}
