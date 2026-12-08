"use client";

import { useEffect, useState } from "react";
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
    const [data, setData] = useState<Posts | null>(cached);
    useEffect(() => {
        if (!enabled) return;
        let live = true;
        axios
            .get<{ posts: PostRow[] }>("/api/campaigns/posts")
            .then((r) => {
                cached = { posts: r.data.posts, at: Date.now() };
                if (live) setData(cached);
            })
            .catch((e) => toast.error(extractApiError(e, "Failed to load posts")));
        return () => {
            live = false;
        };
    }, [enabled]);
    return data;
}

export default function ComposePosts({ data }: { data: Posts | null }) {
    const [tab, setTab] = useState<Tab>("drafts");
    const [channel, setChannel] = useState<string | null>(null);
    const posts = byChannel(data?.posts ?? [], channel);
    const count = (t: Tab) => posts.filter((p) => tabOf(p) === t).length;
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
                />
            ) : (
                <p className="py-10 text-center text-sm text-muted-foreground">Loading…</p>
            )}
        </div>
    );
}
