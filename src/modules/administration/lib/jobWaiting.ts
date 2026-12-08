import "server-only";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { channelOf } from "@/modules/campaigns/lib/post";
import { REBUILDABLE_PUSH_KINDS } from "@/shared/lib/whatsapp/notifyBill";
import { STUCK_AFTER_MS, takeableWhere } from "@/shared/lib/counter/queueTake";
import { isDue } from "@/shared/lib/backup/schedule";
import { addInterval } from "@/shared/lib/format/addInterval";
import { nextDueAt } from "./runTaskRecurrences";

// ── What each scheduled job will act on at its next run ───────────────────────
// Administration → Scheduled → System jobs → "Waiting". Each list follows the
// job's own rule (read-only): what it would pick up if it ran now. Jobs that only
// find work while running (stock check, reviews sync, staging copy) have none.

export type WaitingItem = { label: string; detail?: string; at?: string; href?: string };
export type JobWaiting = { count: number; summary: string; items: WaitingItem[] };

/** The pieces the Scheduled API has already read, reused so nothing is read twice. */
export type WaitingInputs = {
    now: Date;
    /** One line per post + time, channels not yet shared (all future and past). */
    posts: { id: number; caption: string; scheduledAt: Date; channels: string[] }[];
    campaigns: { id: number; name: string; title: string; channel: string; status: string; scheduledAt: Date | null }[];
    reminders: { enabled: boolean; ranToday: boolean; skipToday: boolean; list: { name: string; balance: number; overCap?: boolean }[] };
    emails: { label: string; enabled: boolean; rows: { name: string }[] }[];
    recurring: { id: number; title: string; leadDays: number; unit: string; every: number; totalCount: number | null; anchorAt: Date; lastOccurrenceNo: number }[];
};

const MAX_ITEMS = 25;
const short = (s: string, n = 70) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const iso = (d: Date) => d.toISOString();
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Which channels each posting job sends — the rest are shared by hand. */
const POST_JOBS: Record<string, (c: string) => boolean> = {
    googlePosts: (c) => c.startsWith("GOOGLE"),
    facebookPosts: (c) => c.startsWith("FACEBOOK"),
    instagramPosts: (c) => c.startsWith("INSTAGRAM"),
    blogPosts: (c) => c === "BLOG",
};
const sentByApp = (c: string) => Object.values(POST_JOBS).some((f) => f(c));

function postWaiting(lines: WaitingInputs["posts"], now: Date, pick: (c: string) => boolean): JobWaiting {
    const mine = lines.map((p) => ({ ...p, channels: p.channels.filter(pick) })).filter((p) => p.channels.length);
    const due = mine.filter((p) => p.scheduledAt <= now);
    const next = mine.find((p) => p.scheduledAt > now);
    const items = due.slice(0, MAX_ITEMS).map((p) => ({
        label: short(p.caption || "(no text)"),
        detail: p.channels.map((c) => channelOf(c)?.label ?? c).join(", "),
        at: iso(p.scheduledAt),
        href: `/office/campaigns/posts/${p.id}`,
    }));
    const summary = due.length
        ? `${plural(due.length, "post")} due now`
        : next ? `Nothing due — next post ${next.scheduledAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}` : "No scheduled posts";
    return { count: due.length, summary, items };
}

export async function jobWaiting(inp: WaitingInputs): Promise<Record<string, JobWaiting>> {
    const { now } = inp;
    const out: Record<string, JobWaiting> = {};

    for (const [key, pick] of Object.entries(POST_JOBS)) out[key] = postWaiting(inp.posts, now, pick);
    const byHand = postWaiting(inp.posts, now, (c) => !sentByApp(c));
    out.postReminders = { ...byHand, summary: byHand.count ? `${plural(byHand.count, "post")} to share by hand` : byHand.summary };

    // Campaigns: due now first, then the next few.
    const sched = inp.campaigns.filter((c) => c.status === "SCHEDULED" && c.scheduledAt);
    const dueCamp = sched.filter((c) => c.scheduledAt! <= now);
    out.campaigns = {
        count: dueCamp.length,
        summary: dueCamp.length ? `${plural(dueCamp.length, "campaign")} due now` : sched.length ? `${plural(sched.length, "campaign")} scheduled, none due yet` : "No scheduled campaigns",
        items: sched.slice(0, MAX_ITEMS).map((c) => ({ label: c.title, detail: c.name, at: iso(c.scheduledAt!), href: c.channel === "WHATSAPP" ? "/office/campaigns/whatsapp" : c.channel === "EMAIL" ? "/office/campaigns/newsletter" : "/office/campaigns" })),
    };

    // Due reminders: the preview the job itself uses.
    const r = inp.reminders;
    const going = r.list.filter((p) => !p.overCap);
    out.dueReminders = {
        count: r.enabled && !r.ranToday && !r.skipToday ? going.length : 0,
        summary: !r.enabled ? "Automatic reminders are off" : r.ranToday ? "Today's run is done" : r.skipToday ? "Today is a \"Don't send on\" day" : going.length ? `${plural(going.length, "customer")} · ₹${Math.round(going.reduce((s, p) => s + p.balance, 0)).toLocaleString("en-IN")}` : "Nobody to remind",
        items: going.slice(0, MAX_ITEMS).map((p) => ({ label: p.name, detail: `₹${Math.round(p.balance).toLocaleString("en-IN")}`, href: "/office/crm/due-reminders" })),
    };

    const on = inp.emails.filter((g) => g.enabled);
    const mails = on.flatMap((g) => g.rows.map((e) => ({ label: e.name, detail: g.label })));
    out.emailReminders = {
        count: mails.length,
        summary: !on.length ? "Switched off" : mails.length ? plural(mails.length, "email") : "Nobody waiting",
        items: mails.slice(0, MAX_ITEMS),
    };

    // Counter queue, ticket auto-moves and backup read the DB; side by side.
    const since = new Date(now.getTime() - 86_400_000);
    const stuckBefore = new Date(now.getTime() - STUCK_AFTER_MS);
    const [pushes, queuedEmails, rules, backupRow] = await Promise.all([
        prisma.billNotification.count({ where: { createdAt: { gte: since }, ...takeableWhere("pushStatus", stuckBefore, REBUILDABLE_PUSH_KINDS) } }),
        prisma.emailNotification.count({ where: { createdAt: { gte: since }, status: "queued" } }),
        prisma.ticketStatus.findMany({
            where: { autoMoveAfterDays: { not: null }, autoMoveToId: { not: null } },
            select: { id: true, label: true, autoMoveAfterDays: true, autoMoveTo: { select: { label: true } } },
        }),
        prisma.backupConfig.findUnique({ where: { id: 1 } }),
    ]);
    out.counterQueue = {
        count: pushes + queuedEmails,
        summary: pushes + queuedEmails ? [pushes && plural(pushes, "app notification"), queuedEmails && plural(queuedEmails, "email")].filter(Boolean).join(" · ") : "Nothing queued",
        items: [],
    };

    const moving = (
        await Promise.all(
            rules.map(async (rule) => {
                const cutoff = new Date(now.getTime() - rule.autoMoveAfterDays! * 86_400_000);
                const ts = await prisma.ticket.findMany({
                    where: { status: rule.id, statusEnteredAt: { lte: cutoff } },
                    select: { id: true, title: true, statusEnteredAt: true },
                    orderBy: { statusEnteredAt: "asc" },
                    take: MAX_ITEMS,
                });
                return ts.map((t) => ({
                    label: `#${t.id}${t.title ? ` ${short(t.title, 50)}` : ""}`,
                    detail: `${rule.label} → ${rule.autoMoveTo?.label ?? "?"}`,
                    at: t.statusEnteredAt ? iso(t.statusEnteredAt) : undefined,
                    href: `/office/repairing/tickets/${t.id}`,
                }));
            }),
        )
    ).flat();
    out.statusAutoMoves = {
        count: moving.length,
        summary: !rules.length ? "No auto-move rules" : moving.length ? `${plural(moving.length, "ticket")} will move (unless the customer wrote)` : "No ticket due to move",
        items: moving.slice(0, MAX_ITEMS),
    };

    // Recurring tasks: made once due date − lead days has come.
    const tasks = inp.recurring
        .map((t) => ({ t, dueAt: nextDueAt(t) }))
        .filter((x): x is { t: (typeof inp.recurring)[number]; dueAt: Date } => x.dueAt !== null)
        .map((x) => ({ ...x, makeAt: addInterval(x.dueAt, "day", -x.t.leadDays) }))
        .sort((a, b) => a.makeAt.getTime() - b.makeAt.getTime());
    const makeNow = tasks.filter((x) => x.makeAt <= now);
    out.recurringTasks = {
        count: makeNow.length,
        summary: makeNow.length ? `${plural(makeNow.length, "task")} to make` : tasks.length ? `Nothing to make — next ${tasks[0].t.title}, ${tasks[0].makeAt.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" })}` : "No recurring tasks",
        items: (makeNow.length ? makeNow : tasks.slice(0, 5)).slice(0, MAX_ITEMS).map((x) => ({
            label: x.t.title,
            detail: `due ${x.dueAt.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" })}`,
            at: iso(x.makeAt),
            href: "/office/administration/recurring",
        })),
    };

    // Backup: what the schedule says about the coming hour.
    if (backupRow) {
        const nextHour = new Date(Math.floor(now.getTime() / 3_600_000) * 3_600_000 + 3_600_000);
        const res = isDue(backupRow, nextHour);
        const last = backupRow.lastRunAt ? `last scheduled backup ${backupRow.lastRunAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}` : "no scheduled backup yet";
        out.backupDue = { count: res.due ? 1 : 0, summary: `${res.due ? "Backup due at the next check" : `Next check: ${res.reason}`} · ${last}`, items: [] };
    }
    out.backup = { count: 0, summary: "Runs every night at 22:00 — nothing queues for it", items: [] };

    return out;
}
