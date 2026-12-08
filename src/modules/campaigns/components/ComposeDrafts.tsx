"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import axios from "axios";
import { toast } from "sonner";
import { extractApiError } from "@/shared/lib/api/extractApiError";
import { channelOf, type PostRow } from "@/modules/campaigns/lib/post";
import { cloudinaryThumb } from "@/shared/lib/cloudinaryImage";
import { postTime } from "./PostsCalendar";

/**
 * Saved drafts for Compose's "Drafts" tab. The list is kept in memory for the
 * tab's life, so switching New post ⇄ Drafts shows it at once and refreshes
 * quietly behind (same /api/campaigns/posts read Queue & Calendar makes).
 */
let cached: PostRow[] | null = null;

export function useDraftPosts(enabled = true) {
    const [drafts, setDrafts] = useState<PostRow[] | null>(cached);
    useEffect(() => {
        if (!enabled) return;
        let live = true;
        axios
            .get<{ posts: PostRow[] }>("/api/campaigns/posts")
            .then((r) => {
                cached = r.data.posts
                    .filter((p) => p.status === "DRAFT")
                    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
                if (live) setDrafts(cached);
            })
            .catch((e) => toast.error(extractApiError(e, "Failed to load drafts")));
        return () => {
            live = false;
        };
    }, [enabled]);
    return drafts;
}

const when = (iso: string) =>
    new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export default function ComposeDrafts({ drafts }: { drafts: PostRow[] | null }) {
    if (!drafts) return <p className="py-10 text-center text-sm text-muted-foreground">Loading…</p>;
    if (!drafts.length)
        return (
            <div className="rounded-xl border py-10 text-center">
                <p className="font-medium">No drafts</p>
                <p className="text-sm text-muted-foreground">Press “Save as draft” on a post to keep it here.</p>
            </div>
        );
    return (
        <div className="divide-y rounded-xl border">
            {drafts.map((p) => {
                const t = postTime(p);
                return (
                    <Link key={p.id} href={`/office/campaigns/posts/${p.id}`} className="flex items-start gap-4 px-4 py-3 hover:bg-muted/50">
                        {p.mediaUrl && !p.mediaType?.startsWith("video/") ? (
                            // eslint-disable-next-line @next/next/no-img-element -- a signed private R2 link
                            <img src={cloudinaryThumb(p.mediaUrl, 96)} alt="" className="h-12 w-12 shrink-0 rounded-lg bg-muted object-cover" />
                        ) : (
                            <div className="h-12 w-12 shrink-0 rounded-lg bg-muted" />
                        )}
                        <div className="min-w-0 flex-1 space-y-1">
                            <p className="line-clamp-2 text-sm">{p.caption || <span className="text-muted-foreground">No text yet</span>}</p>
                            <div className="flex flex-wrap items-center gap-1.5">
                                {p.channels.map((c) => (
                                    <span key={c} className="rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                                        {channelOf(c)?.short ?? c}
                                    </span>
                                ))}
                                {p.campaign && <span className="text-xs text-muted-foreground">· {p.campaign.name}</span>}
                            </div>
                        </div>
                        <div className="shrink-0 space-y-0.5 text-right text-xs text-muted-foreground">
                            {t && <div>plan {when(t.toISOString())}</div>}
                            <div>saved {when(p.updatedAt)}</div>
                            {p.createdByName && <div>{p.createdByName}</div>}
                        </div>
                    </Link>
                );
            })}
        </div>
    );
}
