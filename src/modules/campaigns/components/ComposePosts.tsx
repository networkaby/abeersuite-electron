"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CalendarX, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { confirmAction } from "@/shared/lib/ui/confirmStore";
import axios from "axios";
import { toast } from "sonner";
import { extractApiError } from "@/shared/lib/api/extractApiError";
import type { PostRow } from "@/modules/campaigns/lib/post";
import PostDayList, { ChannelFilter, byChannel } from "./PostDayList";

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

    // Optimistic: the row changes at once and comes back if the server refuses.
    const swap = (id: number, row: PostRow | null) => {
        if (!data) return;
        onData({ ...data, posts: row ? data.posts.map((p) => (p.id === id ? row : p)) : data.posts.filter((p) => p.id !== id) });
    };
    const remove = async (p: PostRow) => {
        if (!(await confirmAction({ title: "Delete this post?", body: "Its photo and posted record go too. This cannot be undone.", confirmLabel: "Delete" }))) return;
        const before = data;
        swap(p.id, null);
        try {
            await axios.delete(`/api/campaigns/posts/${p.id}`);
            toast.success("Post deleted");
        } catch (e) {
            if (before) onData(before);
            toast.error(extractApiError(e, "Failed to delete the post"));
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
    // Queue and Drafts only — a Sent post's delete would not take it down from the channels (owner, 2026-12-08).
    const actions =
        tab === "sent"
            ? undefined
            : (p: PostRow) => (
                  <>
                      <Button asChild size="icon" variant="ghost" className="h-8 w-8" title="Edit">
                          <Link href={`/office/campaigns/posts/${p.id}`} aria-label="Edit">
                              <Pencil className="h-4 w-4" />
                          </Link>
                      </Button>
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
            {data ? (
                <PostDayList
                    posts={posts.filter((p) => tabOf(p) === tab)}
                    now={data.at}
                    newestFirst={tab === "sent"}
                    empty={tab === "queue" ? "Nothing scheduled" : tab === "drafts" ? "No drafts" : "Nothing posted yet"}
                    actions={actions}
                />
            ) : (
                <p className="py-10 text-center text-sm text-muted-foreground">Loading…</p>
            )}
        </div>
    );
}
