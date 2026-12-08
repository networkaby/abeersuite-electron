"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import axios from "axios";
import { toast } from "sonner";
import { CalendarFold, ChevronLeft, ChevronRight, List, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { extractApiError } from "@/shared/lib/api/extractApiError";
import type { PostRow } from "@/modules/campaigns/lib/post";
import PostDayList, { ChannelFilter, byChannel } from "./PostDayList";
import CampaignsHeader from "./CampaignsHeader";
import PostsCalendar, { postTime, weekStart } from "./PostsCalendar";
import { formatDate } from "@/shared/lib/format/formatDate";

type View = "calendar" | "list";
type Tab = "queue" | "sent";

const VIEW_KEY = "campaigns.posts.view";
const readView = (): View => {
    try {
        return localStorage.getItem(VIEW_KEY) === "list" ? "list" : "calendar";
    } catch {
        return "calendar";
    }
};

const DAY_MS = 864e5;
/**
 * By status, never by time: Queue = Scheduled (goes out by itself or waits to be
 * shared); Sent = done. Drafts live on Compose's Drafts tab (owner, 2026-12-08).
 * A Scheduled post always has a time (post.ts normalises it).
 */
function tabOf(p: PostRow): Tab | null {
    if (p.status === "DONE") return "sent";
    return p.status === "DRAFT" ? null : "queue";
}

/**
 * Every post — as a week time table (past and future in their hour slots) or as
 * a list in Buffer's Queue / Sent tabs. Opening one shows its photo and
 * the Share / Done buttons.
 */
export default function PostsQueue() {
    // "Now" is taken when the list arrives, so a re-render never moves a post.
    const [data, setData] = useState<{ posts: PostRow[]; at: number } | null>(null);
    const [view, setView] = useState<View>("calendar");
    const [tab, setTab] = useState<Tab>("queue");
    const [week, setWeek] = useState<Date | null>(null);
    const [channel, setChannel] = useState<string | null>(null);
    const viewRead = useRef(false);

    const load = useCallback(() => {
        axios
            .get<{ posts: PostRow[] }>("/api/campaigns/posts")
            .then((r) => {
                const at = Date.now();
                // First arrival: also take the view this PC last used (localStorage is client-only).
                if (!viewRead.current) {
                    viewRead.current = true;
                    setView(readView());
                }
                setData({ posts: r.data.posts, at });
                setWeek((w) => w ?? weekStart(new Date(at)));
            })
            .catch((e) => toast.error(extractApiError(e, "Failed to load posts")));
    }, []);
    useEffect(load, [load]);

    const pickView = (v: View) => {
        setView(v);
        try {
            localStorage.setItem(VIEW_KEY, v);
        } catch {
            /* private window — the choice just isn't remembered */
        }
    };

    const now = data?.at ?? 0;
    const posts = byChannel(data?.posts ?? [], channel);
    const undated = posts.filter((p) => !postTime(p));
    const weekEnd = week ? new Date(week.getTime() + 6 * DAY_MS) : null;
    const shiftWeek = (n: number) => week && setWeek(new Date(week.getFullYear(), week.getMonth(), week.getDate() + n * 7));

    const listed = posts.filter((p) => tabOf(p) === tab);
    const count = (t: Tab) => posts.filter((p) => tabOf(p) === t).length;

    return (
        <ScrollArea className="h-full" type="always">
            <div className="mx-auto max-w-6xl space-y-4 px-6 pt-4 pb-10">
                <CampaignsHeader
                    icon={CalendarFold}
                    title="Queue & Calendar"
                    description="Past and coming posts in their time slots. Open one to share it on each channel and mark it done."
                    actions={
                        <>
                            <div className="flex rounded-lg border p-0.5">
                                <Button size="sm" variant={view === "list" ? "secondary" : "ghost"} onClick={() => pickView("list")}>
                                    <List className="mr-1.5 h-4 w-4" /> List
                                </Button>
                                <Button size="sm" variant={view === "calendar" ? "secondary" : "ghost"} onClick={() => pickView("calendar")}>
                                    <CalendarFold className="mr-1.5 h-4 w-4" /> Calendar
                                </Button>
                            </div>
                            <Button asChild>
                                <Link href="/office/campaigns/posts/new">
                                    <Plus className="mr-2 h-4 w-4" /> New post
                                </Link>
                            </Button>
                        </>
                    }
                />

                <div className="flex flex-wrap items-center gap-2">
                    {view === "calendar" ? (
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
                    ) : (
                        <div className="flex gap-1 border-b">
                            {(["queue", "sent"] as const).map((t) => (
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
                    )}
                    <ChannelFilter channel={channel} onChannel={setChannel} />
                </div>

                {data === null || !week ? (
                    <p className="py-10 text-center text-sm text-muted-foreground">Loading…</p>
                ) : view === "calendar" ? (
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
                ) : (
                    <PostDayList posts={listed} now={now} newestFirst={tab === "sent"} empty={tab === "queue" ? "Nothing scheduled" : "Nothing posted yet"} />
                )}
            </div>
        </ScrollArea>
    );
}
