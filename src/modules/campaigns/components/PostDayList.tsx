"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { CalendarFold, Check } from "lucide-react";
import { POST_CHANNELS, channelOf, pendingChannels, type PostRow } from "@/modules/campaigns/lib/post";
import { cloudinaryThumb } from "@/shared/lib/cloudinaryImage";
import { postTime } from "./PostsCalendar";

/**
 * The Buffer-style post list, grouped by day, shown
 * on Compose's Posts tab (Queue / Drafts / Sent); the channel chips also on Queue & Calendar.
 */

const DAY_MS = 864e5;
const timeLabel = (d: Date) => d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
const startOfDay = (now: number) => {
    const d = new Date(now);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};
const dayHeading = (d: Date, now: number) => {
    const days = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - startOfDay(now)) / DAY_MS);
    const date = d.toLocaleDateString("en-IN", { day: "numeric", month: "long" });
    return days === 0 ? `Today, ${date}` : days === 1 ? `Tomorrow, ${date}` : days === -1 ? `Yesterday, ${date}` : d.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });
};

function ChannelChips({ post }: { post: PostRow }) {
    const waiting = pendingChannels(post);
    return (
        <span className="flex flex-wrap gap-1.5">
            {post.channels.map((c) => {
                const shared = !waiting.includes(c);
                return (
                    <span
                        key={c}
                        className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium ${
                            shared ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300" : "bg-muted text-muted-foreground"
                        }`}
                    >
                        {shared && <Check size={11} />}
                        {channelOf(c)?.short ?? c}
                    </span>
                );
            })}
        </span>
    );
}

/** "All channels" + one chip per ready channel; null = all. */
export function ChannelFilter({ channel, onChannel }: { channel: string | null; onChannel: (c: string | null) => void }) {
    return (
        <div className="ml-auto flex flex-wrap gap-1">
            {[{ value: null, short: "All channels" }, ...POST_CHANNELS.filter((c) => c.ready)].map((c) => (
                <button
                    key={c.value ?? "all"}
                    type="button"
                    onClick={() => onChannel(c.value)}
                    className={`rounded-md border px-2 py-1 text-xs ${channel === c.value ? "border-primary bg-primary/10 font-medium" : "text-muted-foreground"}`}
                >
                    {c.short}
                </button>
            ))}
        </div>
    );
}

export const byChannel = (posts: PostRow[], channel: string | null) => posts.filter((p) => !channel || p.channels.includes(channel));

/**
 * Posts grouped under day headings; `newestFirst` for Sent, else soonest first.
 * `actions` puts buttons at the row's right end, outside its link.
 * `onPick` makes a row click choose it (highlighted while `picked`) instead of opening it.
 */
export default function PostDayList({
    posts,
    now,
    newestFirst = false,
    empty,
    actions,
    onPick,
    picked,
}: {
    posts: PostRow[];
    now: number;
    newestFirst?: boolean;
    empty: string;
    actions?: (p: PostRow) => ReactNode;
    onPick?: (p: PostRow) => void;
    picked?: number | null;
}) {
    if (!posts.length)
        return (
            <div className="rounded-xl border border-dashed py-14 text-center">
                <CalendarFold className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />
                <p className="font-medium">{empty}</p>
                <p className="text-sm text-muted-foreground">Write one for the WhatsApp Channel and Google Business Profile.</p>
            </div>
        );
    const sorted = [...posts].sort((a, b) => {
        const ta = postTime(a)?.getTime() ?? 0;
        const tb = postTime(b)?.getTime() ?? 0;
        return newestFirst ? tb - ta : ta - tb;
    });
    const byDay = new Map<string, PostRow[]>();
    for (const p of sorted) {
        const t = postTime(p);
        const k = t ? dayHeading(t, now) : "No date";
        byDay.set(k, [...(byDay.get(k) ?? []), p]);
    }
    return (
        <>
            {[...byDay].map(([day, ps]) => (
                <section key={day} className="space-y-2">
                    <h2 className="text-sm font-semibold">{day}</h2>
                    <div className="divide-y rounded-xl border">
                        {ps.map((p) => {
                            const t = postTime(p);
                            const draft = p.status === "DRAFT";
                            const late = p.status === "SCHEDULED" && t && t.getTime() <= now;
                            return (
                                <div key={p.id} className={`flex items-center gap-2 pr-3 hover:bg-muted/50 ${picked === p.id ? "bg-primary/10" : ""}`}>
                                <Link
                                    href={`/office/campaigns/posts/${p.id}`}
                                    onClick={onPick ? (e) => (e.preventDefault(), onPick(p)) : undefined}
                                    aria-current={picked === p.id || undefined}
                                    className="flex min-w-0 flex-1 items-start gap-4 px-4 py-3"
                                >
                                    <div className={`w-16 shrink-0 pt-0.5 text-xs ${late ? "font-medium text-amber-700 dark:text-amber-400" : "text-muted-foreground"}`}>
                                        {t ? (draft ? `plan ${timeLabel(t)}` : timeLabel(t)) : "—"}
                                    </div>
                                    {p.mediaUrl && !p.mediaType?.startsWith("video/") ? (
                                        // eslint-disable-next-line @next/next/no-img-element -- a signed private R2 link
                                        <img src={cloudinaryThumb(p.mediaUrl, 96)} alt="" className="h-12 w-12 shrink-0 rounded-lg bg-muted object-cover" />
                                    ) : (
                                        <div className="h-12 w-12 shrink-0 rounded-lg bg-muted" />
                                    )}
                                    <div className="min-w-0 flex-1 space-y-1">
                                        <p className="line-clamp-2 text-sm">{p.caption}</p>
                                        <div className="flex flex-wrap items-center gap-2">
                                            <ChannelChips post={p} />
                                            {p.campaign && <span className="text-xs text-muted-foreground">· {p.campaign.name}</span>}
                                        </div>
                                    </div>
                                    {p.createdByName && <div className="shrink-0 text-xs text-muted-foreground">{p.createdByName}</div>}
                                </Link>
                                {actions && <div className="flex shrink-0 gap-1">{actions(p)}</div>}
                                </div>
                            );
                        })}
                    </div>
                </section>
            ))}
        </>
    );
}
