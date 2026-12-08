"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import axios from "axios";
import { toast } from "sonner";
import { CalendarFold, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { extractApiError } from "@/shared/lib/api/extractApiError";
import type { PostRow } from "@/modules/campaigns/lib/post";
import { ChannelFilter, byChannel } from "./PostDayList";
import CampaignsHeader from "./CampaignsHeader";
import PostsCalendar, { postTime, weekStart } from "./PostsCalendar";
import { formatDate } from "@/shared/lib/format/formatDate";

const DAY_MS = 864e5;
/**
 * Every post on a week time table (past and future in their hour slots). The
 * Queue / Drafts / Sent list lives on Compose's Posts tab since 2026-12-08 (owner:
 * calendar only here). Opening one shows its photo and the Share / Done buttons.
 */
export default function PostsQueue() {
    // "Now" is taken when the list arrives, so a re-render never moves a post.
    const [data, setData] = useState<{ posts: PostRow[]; at: number } | null>(null);
    const [week, setWeek] = useState<Date | null>(null);
    const [channel, setChannel] = useState<string | null>(null);

    const load = useCallback(() => {
        axios
            .get<{ posts: PostRow[] }>("/api/campaigns/posts")
            .then((r) => {
                const at = Date.now();
                setData({ posts: r.data.posts, at });
                setWeek((w) => w ?? weekStart(new Date(at)));
            })
            .catch((e) => toast.error(extractApiError(e, "Failed to load posts")));
    }, []);
    useEffect(load, [load]);

    const now = data?.at ?? 0;
    const posts = byChannel(data?.posts ?? [], channel);
    const undated = posts.filter((p) => !postTime(p));
    const weekEnd = week ? new Date(week.getTime() + 6 * DAY_MS) : null;
    const shiftWeek = (n: number) => week && setWeek(new Date(week.getFullYear(), week.getMonth(), week.getDate() + n * 7));

    return (
        <ScrollArea className="h-full" type="always">
            <div className="mx-auto max-w-6xl space-y-4 px-6 pt-4 pb-10">
                <CampaignsHeader
                    icon={CalendarFold}
                    title="Social Media Calendar"
                    description="Past and coming posts in their time slots. Open one to share it on each channel and mark it done."
                    actions={
                        <>
                            <Button asChild>
                                <Link href="/office/campaigns/posts/new">
                                    <Plus className="mr-2 h-4 w-4" /> New post
                                </Link>
                            </Button>
                        </>
                    }
                />

                <div className="flex flex-wrap items-center gap-2">
                        <div className="flex items-center gap-1.5">
                            <Button size="icon" variant="outline" className="h-8 w-8" onClick={() => shiftWeek(-1)} aria-label="Previous week">
                                <ChevronLeft className="h-4 w-4" />
                            </Button>
                            <Button size="icon" variant="outline" className="h-8 w-8" onClick={() => shiftWeek(1)} aria-label="Next week">
                                <ChevronRight className="h-4 w-4" />
                            </Button>
                            <span className="px-1 text-sm font-medium">
                                {week && weekEnd
                                    ? `${week.toLocaleDateString("en-IN", { day: "numeric", month: "short" })} – ${formatDate(weekEnd)}`
                                    : "…"}
                            </span>
                            <Button size="sm" variant="outline" onClick={() => data && setWeek(weekStart(new Date(data.at)))}>
                                Today
                            </Button>
                        </div>
                    <ChannelFilter channel={channel} onChannel={setChannel} />
                </div>

                {data === null || !week ? (
                    <p className="py-10 text-center text-sm text-muted-foreground">Loading…</p>
                ) : (
                    <>
                        {undated.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5 text-xs">
                                <span className="text-muted-foreground">No date:</span>
                                {undated.map((p) => (
                                    <Link
                                        key={p.id}
                                        href={`/office/campaigns/posts/${p.id}`}
                                        className="max-w-60 truncate rounded-md bg-violet-100 px-2 py-1 text-violet-900 hover:opacity-80 dark:bg-violet-500/15 dark:text-violet-200"
                                    >
                                        {p.caption}
                                    </Link>
                                ))}
                            </div>
                        )}
                        <PostsCalendar posts={posts} start={week} now={now} />
                        <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
                            <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-emerald-200" />Posted</span>
                            <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-amber-200" />Time passed, still to share</span>
                            <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-violet-200" />Coming</span>
                            <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm border border-dashed border-muted-foreground" />Draft — waits for staff</span>
                            <span><span className="mr-1 inline-block h-0.5 w-3 bg-red-500 align-middle" />Now</span>
                        </div>
                    </>
                )}
            </div>
        </ScrollArea>
    );
}
