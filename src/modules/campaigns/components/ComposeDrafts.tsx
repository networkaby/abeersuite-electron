"use client";

import { useEffect, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { extractApiError } from "@/shared/lib/api/extractApiError";
import type { PostRow } from "@/modules/campaigns/lib/post";
import PostDayList, { ChannelFilter, byChannel } from "./PostDayList";

/**
 * Saved drafts for Compose's "Drafts" tab — their only list since 2026-12-08
 * (Queue & Calendar keeps Queue / Sent). Kept in memory for the tab's life, so
 * New post ⇄ Drafts shows it at once and refreshes quietly behind.
 */
type Drafts = { posts: PostRow[]; at: number };
let cached: Drafts | null = null;

export function useDraftPosts(enabled = true) {
    const [drafts, setDrafts] = useState<Drafts | null>(cached);
    useEffect(() => {
        if (!enabled) return;
        let live = true;
        axios
            .get<{ posts: PostRow[] }>("/api/campaigns/posts")
            .then((r) => {
                cached = { posts: r.data.posts.filter((p) => p.status === "DRAFT"), at: Date.now() };
                if (live) setDrafts(cached);
            })
            .catch((e) => toast.error(extractApiError(e, "Failed to load drafts")));
        return () => {
            live = false;
        };
    }, [enabled]);
    return drafts;
}

export default function ComposeDrafts({ drafts }: { drafts: Drafts | null }) {
    const [channel, setChannel] = useState<string | null>(null);
    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
                <ChannelFilter channel={channel} onChannel={setChannel} />
            </div>
            {drafts ? (
                <PostDayList posts={byChannel(drafts.posts, channel)} now={drafts.at} empty="No drafts" />
            ) : (
                <p className="py-10 text-center text-sm text-muted-foreground">Loading…</p>
            )}
        </div>
    );
}
