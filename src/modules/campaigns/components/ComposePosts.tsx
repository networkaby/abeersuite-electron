"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CalendarCheck, CalendarX, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { confirmAction } from "@/shared/lib/ui/confirmStore";
import axios from "axios";
import { toast } from "sonner";
import { extractApiError } from "@/shared/lib/api/extractApiError";
import { channelOf, takeDownHow, type PostRow } from "@/modules/campaigns/lib/post";
import PostDayList, { ChannelFilter, byChannel } from "./PostDayList";
import PostPreviews from "./PostPreviews";
import { postPreviewItems } from "@/modules/campaigns/lib/postPreviewItems";

/**
 * Compose's "Posts" tab: every post by status — Queue / Drafts / Sent — the only
 * list view since 2026-12-08 (Queue & Calendar is the calendar only). Kept in
 * memory for the tab's life, so New post ⇄ Posts shows it at once and refreshes
 * quietly behind.
 */
type Posts = { posts: PostRow[]; at: number };
type Tab = "queue" | "drafts" | "sent";
let cached: Posts | null = null;

/** By status, never by time; a Scheduled post always has a time (post.ts). */
const tabOf = (p: PostRow): Tab => (p.status === "DONE" ? "sent" : p.status === "DRAFT" ? "drafts" : "queue");

export function useComposePosts(enabled = true) {
    const [data, setDataRaw] = useState<Posts | null>(cached);
    const setData = (next: Posts) => {
        cached = next;
        setDataRaw(next);
    };
    useEffect(() => {
        if (!enabled) return;
        let live = true;
        axios
            .get<{ posts: PostRow[] }>("/api/campaigns/posts")
            .then((r) => {
                if (live) setData({ posts: r.data.posts, at: Date.now() });
                else cached = { posts: r.data.posts, at: Date.now() };
            })
            .catch((e) => toast.error(extractApiError(e, "Failed to load posts")));
        return () => {
            live = false;
        };
    }, [enabled]);
    return [data, setData] as const;
}

export default function ComposePosts({ data, onData }: { data: Posts | null; onData: (next: Posts) => void }) {
    const [tab, setTab] = useState<Tab>("drafts");
    const [channel, setChannel] = useState<string | null>(null);
    const posts = byChannel(data?.posts ?? [], channel);
    const count = (t: Tab) => posts.filter((p) => tabOf(p) === t).length;

    // Row click → preview on the right, like the editor's. The list carries no photo
    // links, so the clicked post is read once (GET /posts/:id) and kept by id.
    const [picked, setPicked] = useState<number | null>(null);
    const [full, setFull] = useState<Record<number, PostRow>>({});
    const [previewOf, setPreviewOf] = useState<string | null>(null);
    const pick = (p: PostRow) => {
        setPicked(p.id);
        setPreviewOf(null);
        if (full[p.id]?.updatedAt === p.updatedAt) return;
        axios
            .get<PostRow>(`/api/campaigns/posts/${p.id}`)
            .then((r) => setFull((m) => ({ ...m, [p.id]: r.data })))
            .catch((e) => toast.error(extractApiError(e, "Failed to load the post")));
    };
    const pickedRow = picked != null ? (data?.posts.find((p) => p.id === picked) ?? null) : null;
    const previewItems = pickedRow && full[pickedRow.id] ? postPreviewItems(full[pickedRow.id]) : null;

    // Optimistic: the row changes at once and comes back if the server refuses.
    const swap = (id: number, row: PostRow | null) => {
        if (!data) return;
        onData({ ...data, posts: row ? data.posts.map((p) => (p.id === id ? row : p)) : data.posts.filter((p) => p.id !== id) });
    };
    const remove = async (p: PostRow) => {
        // A sent post: say per channel what happens, then take it down there too.
        const sent = p.status === "DONE" || p.shares.length > 0;
        const lines = sent
            ? [...new Map(p.shares.map((sh) => [sh.channel, sh])).values()].map((sh) => {
                  const how = takeDownHow(sh);
                  const name = channelOf(sh.channel)?.label ?? sh.channel;
                  return how === "app" ? `${name} — removed by the app` : how === "expires" ? `${name} — disappears by itself within 24 hours` : `${name} — delete it by hand on the platform`;
              })
            : [];
        const body = sent ? (
            <div className="space-y-2">
                <ul className="list-disc space-y-0.5 pl-5">
                    {lines.map((l) => (
                        <li key={l}>{l}</li>
                    ))}
                </ul>
                <p>Then our record goes. This cannot be undone.</p>
            </div>
        ) : (
            "Its photo and posted record go too. This cannot be undone."
        );
        if (!(await confirmAction({ title: sent ? "Delete this post everywhere?" : "Delete this post?", body, confirmLabel: "Delete" }))) return;
        const before = data;
        swap(p.id, null);
        try {
            await axios.delete(`/api/campaigns/posts/${p.id}`, sent ? { params: { platforms: 1 } } : undefined);
            // Say only what the app really took down; the rest was listed as by hand / expiring.
            const byApp = p.shares.some((sh) => takeDownHow(sh) === "app");
            toast.success(byApp ? "Post deleted from the platforms and here" : "Post deleted here — remove it by hand where listed");
        } catch (e) {
            if (before) onData(before);
            toast.error(extractApiError(e, "Failed to delete the post"));
            // Some platforms may have taken it down already — show the post as it is now.
            if (sent)
                axios
                    .get<PostRow>(`/api/campaigns/posts/${p.id}`)
                    .then((r) => swap(p.id, r.data))
                    .catch(() => undefined);
        }
    };
    const toDraft = async (p: PostRow) => {
        const before = data;
        swap(p.id, { ...p, status: "DRAFT" });
        try {
            const r = await axios.post<PostRow>(`/api/campaigns/posts/${p.id}`, { to: "DRAFT" });
            swap(p.id, r.data);
            toast.success("Moved to drafts");
        } catch (e) {
            if (before) onData(before);
            toast.error(extractApiError(e, "Failed to move the post to drafts"));
        }
    };
    const schedule = async (p: PostRow) => {
        const before = data;
        swap(p.id, { ...p, status: "SCHEDULED" });
        try {
            const r = await axios.post<PostRow>(`/api/campaigns/posts/${p.id}`);
            swap(p.id, r.data);
            toast.success("Scheduled");
        } catch (e) {
            if (before) onData(before);
            toast.error(extractApiError(e, "Failed to schedule the post"));
        }
    };
    // Sent: Delete also takes it down from the platforms where it can (owner, 2026-12-08).
    const actions = (p: PostRow) => (
                  <>
                      <Button asChild size="icon" variant="ghost" className="h-8 w-8" title="Edit">
                          <Link href={`/office/campaigns/posts/${p.id}`} aria-label="Edit">
                              <Pencil className="h-4 w-4" />
                          </Link>
                      </Button>
                      {tab === "drafts" && (
                          // The server schedules only a draft with a time (POST /posts/[id]).
                          <Button
                              size="icon"
                              variant="ghost"
                              className="h-8 w-8"
                              title={p.scheduledAt ? "Schedule" : "Set a time first — open Edit"}
                              aria-label="Schedule"
                              disabled={!p.scheduledAt}
                              onClick={() => void schedule(p)}
                          >
                              <CalendarCheck className="h-4 w-4" />
                          </Button>
                      )}
                      {tab === "queue" && (
                          <Button size="icon" variant="ghost" className="h-8 w-8" title="Move to draft" aria-label="Move to draft" onClick={() => void toDraft(p)}>
                              <CalendarX className="h-4 w-4" />
                          </Button>
                      )}
                      <Button size="icon" variant="ghost" className="h-8 w-8 text-destructive" title="Delete" aria-label="Delete" onClick={() => void remove(p)}>
                          <Trash2 className="h-4 w-4" />
                      </Button>
                  </>
              );
    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
                <div className="flex gap-1 border-b">
                    {(["queue", "drafts", "sent"] as const).map((t) => (
                        <button
                            key={t}
                            type="button"
                            onClick={() => setTab(t)}
                            className={`-mb-px border-b-2 px-3 py-1.5 text-sm capitalize ${tab === t ? "border-primary font-medium" : "border-transparent text-muted-foreground"}`}
                        >
                            {t} <span className="ml-1 rounded bg-muted px-1.5 text-xs">{count(t)}</span>
                        </button>
                    ))}
                </div>
                <ChannelFilter channel={channel} onChannel={setChannel} />
            </div>
            <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
            <div className="min-w-0 space-y-4">
            {data ? (
                <PostDayList
                    posts={posts.filter((p) => tabOf(p) === tab)}
                    now={data.at}
                    newestFirst={tab === "sent"}
                    empty={tab === "queue" ? "Nothing scheduled" : tab === "drafts" ? "No drafts" : "Nothing posted yet"}
                    actions={actions}
                    onPick={pick}
                    picked={picked}
                />
            ) : (
                <p className="py-10 text-center text-sm text-muted-foreground">Loading…</p>
            )}
            </div>
            <aside className="min-w-0 xl:sticky xl:top-4 xl:max-h-[calc(100dvh-6rem)] xl:self-start xl:overflow-y-auto">
                {previewItems ? (
                    <PostPreviews items={previewItems} active={previewOf} onPick={setPreviewOf} />
                ) : (
                    <section className="rounded-xl border bg-muted/40 px-4 py-10 text-center text-sm text-muted-foreground">
                        {pickedRow ? "Loading…" : "Click a post to see how it looks on each platform."}
                    </section>
                )}
            </aside>
            </div>
        </div>
    );
}
