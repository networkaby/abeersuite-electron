import { NextResponse } from "next/server";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { handleApiError } from "@/shared/lib/api";
import { requireScheduledPage } from "@/modules/campaigns/lib/campaignAccess";
import { getReminderSettings, previewDueReminders, remindersBetween } from "@/shared/lib/whatsapp/dueReminders";
import { EMAIL_TEMPLATE_LABEL, isEmailKind } from "@/shared/lib/email/emailTemplates";
import { channelTime, channelOf } from "@/modules/campaigns/lib/post";
import { SCHEDULED_JOBS, nextJobRun, type JobSchedule } from "@/modules/administration/lib/scheduledJobs";
import { nextDueAt } from "@/modules/administration/lib/runTaskRecurrences";
import { addInterval } from "@/shared/lib/format/addInterval";
import { REBUILDABLE_PUSH_KINDS } from "@/shared/lib/whatsapp/notifyBill";
import { STUCK_AFTER_MS, takeableWhere } from "@/shared/lib/counter/queueTake";

/**
 * GET /api/campaigns/timeline?from=YYYY-MM-DD&days=3 — Campaigns → Scheduled's
 * timeline: everything sent and everything due, on every channel, by time, for
 * `days` India days from `from` (default: yesterday, 3 days → yesterday, today,
 * tomorrow; at most 14). Read-only.
 *
 * Sent: due reminders (WhatsApp), emails, campaigns, post shares.
 * Due:  scheduled campaigns, scheduled posts (each channel not yet shared) and
 *       each day's automatic due-reminder run at its send time.
 * Tasks: recurring tasks at the run that makes them; tickets at the run that auto-moves them.
 * System: (past runs: the last 7 days only) daily jobs (backup, stock check) at their time; past job runs (JobRun) that
 *       did something or failed — an empty half-hourly run is left out; counter-queue
 *       items at the next run.
 */

export type TimelineItem = {
    id: string;
    at: string;
    channel: "WHATSAPP" | "EMAIL" | "NOTIFICATION" | "SOCIAL" | "TASKS" | "SYSTEM";
    state: "sent" | "due" | "failed" | "unclear";
    title: string;
    detail: string;
    href: string | null;
};

const DAY_MS = 86_400_000;
const istDate = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const istMidnight = (date: string) => new Date(`${date}T00:00:00+05:30`);
const OFFICE30: JobSchedule = { kind: "office30" };
/** The half-hourly run at or after `t` (never before now — a missed item goes at the next run). */
const runAtOrAfter = (t: Date, now: Date) => nextJobRun(OFFICE30, new Date(Math.max(t.getTime(), now.getTime()) - 1))!;
const JOB_LABEL = Object.fromEntries(SCHEDULED_JOBS.map((j) => [j.key, j.label]));

/** A run worth a line: anything other than all-zero counts and empty lists. */
function didSomething(note: string | null): boolean {
    if (!note) return false;
    let v: unknown;
    try { v = JSON.parse(note); } catch { return true; }
    const busy = (x: unknown): boolean =>
        typeof x === "number" ? x !== 0 : Array.isArray(x) ? x.length > 0 : x && typeof x === "object" ? Object.entries(x).some(([k, y]) => k !== "skipped" && busy(y)) : false;
    return busy(v);
}

export async function GET(req: Request) {
    const { response } = await requireScheduledPage();
    if (response) return response;

    const url = new URL(req.url);
    const fromParam = url.searchParams.get("from");
    const days = Math.min(14, Math.max(1, Number(url.searchParams.get("days")) || 3));
    const fromDate = fromParam && /^\d{4}-\d{2}-\d{2}$/.test(fromParam) ? fromParam : istDate(new Date(Date.now() - DAY_MS));
    const from = istMidnight(fromDate);
    const to = new Date(from.getTime() + days * DAY_MS);

    try {
        const now = new Date();
        const [reminders, emails, campaigns, posts, shares, settings, runs, recurrences, rules, pushes, queuedEmails] = await Promise.all([
            remindersBetween(from, to),
            prisma.emailNotification.findMany({
                where: { createdAt: { gte: from, lt: to } },
                select: { id: true, kind: true, email: true, status: true, createdAt: true },
                orderBy: { createdAt: "desc" },
                take: 500,
            }),
            prisma.campaign.findMany({
                where: { OR: [{ status: "SCHEDULED", scheduledAt: { gte: from, lt: to } }, { status: "SENT", sentAt: { gte: from, lt: to } }] },
                select: { id: true, name: true, title: true, channel: true, status: true, scheduledAt: true, sentAt: true },
            }),
            prisma.post.findMany({
                // scheduledAt is the first channel's time; a later channel copy may still fall in range.
                where: { status: "SCHEDULED", scheduledAt: { lt: to } },
                select: { id: true, caption: true, channels: true, scheduledAt: true, variants: true, shares: { select: { channel: true } } },
            }),
            prisma.postShare.findMany({
                where: { sharedAt: { gte: from, lt: to } },
                select: { id: true, channel: true, sharedAt: true, sharedByName: true, post: { select: { id: true, caption: true } } },
            }),
            getReminderSettings(),
            prisma.jobRun.findMany({ where: { startedAt: { gte: new Date(Math.max(from.getTime(), now.getTime() - 7 * DAY_MS)), lt: to } }, orderBy: { startedAt: "asc" }, take: 2000 }),
            prisma.taskRecurrence.findMany({
                where: { isActive: true, endedAt: null },
                select: { id: true, title: true, unit: true, every: true, totalCount: true, anchorAt: true, lastOccurrenceNo: true, leadDays: true },
                take: 200,
            }),
            prisma.ticketStatus.findMany({
                where: { autoMoveAfterDays: { not: null }, autoMoveToId: { not: null } },
                select: { id: true, label: true, autoMoveAfterDays: true, autoMoveTo: { select: { label: true } } },
            }),
            prisma.billNotification.count({ where: { createdAt: { gte: new Date(now.getTime() - DAY_MS) }, ...takeableWhere("pushStatus", new Date(now.getTime() - STUCK_AFTER_MS), REBUILDABLE_PUSH_KINDS) } }),
            prisma.emailNotification.count({ where: { createdAt: { gte: new Date(now.getTime() - DAY_MS) }, status: "queued" } }),
        ]);

        const items: TimelineItem[] = [
            ...reminders.map((l) => ({
                id: `r${l.id}`, at: l.at, channel: "WHATSAPP" as const,
                state: l.waStatus === "failed" ? ("failed" as const) : l.waStatus === "unclear" ? ("unclear" as const) : ("sent" as const),
                title: `Due reminder · ${l.party}`, detail: `₹${l.amount.toLocaleString("en-IN")} · ${l.mode}`, href: null,
            })),
            ...emails.map((e) => ({
                id: `e${e.id}`, at: e.createdAt.toISOString(), channel: "EMAIL" as const,
                state: e.status === "sent" ? ("sent" as const) : e.status === "pending" ? ("due" as const) : ("failed" as const),
                title: isEmailKind(e.kind) ? EMAIL_TEMPLATE_LABEL[e.kind] : e.kind, detail: e.email ?? e.status, href: null,
            })),
            ...campaigns.map((c) => ({
                id: `c${c.id}`, at: (c.status === "SENT" ? c.sentAt : c.scheduledAt)!.toISOString(),
                channel: c.channel === "WHATSAPP" ? ("WHATSAPP" as const) : ("NOTIFICATION" as const),
                state: c.status === "SENT" ? ("sent" as const) : ("due" as const),
                title: c.title,
                detail: c.channel === "WHATSAPP" ? `WhatsApp broadcast · ${c.name}` : `App notification · ${c.name}`,
                href: c.channel === "WHATSAPP" ? "/office/campaigns/whatsapp" : "/office/campaigns",
            })),
            ...posts.flatMap((p) => {
                // One marker per time: channels sharing a time go together, a copy with its own time stands alone.
                const byTime = new Map<number, string[]>();
                for (const ch of p.channels.filter((c) => !p.shares.some((s) => s.channel === c))) {
                    const at = channelTime(p, ch);
                    if (at && at >= from && at < to) byTime.set(at.getTime(), [...(byTime.get(at.getTime()) ?? []), ch]);
                }
                return [...byTime].map(([at, left]) => ({
                    id: `p${p.id}-${at}`, at: new Date(at).toISOString(), channel: "SOCIAL" as const, state: "due" as const,
                    title: p.caption, detail: `Share on ${left.map((ch) => channelOf(ch)?.label ?? ch).join(", ")}`, href: `/office/campaigns/posts/${p.id}`,
                }));
            }),
            ...shares.map((s) => ({
                id: `s${s.id}`, at: s.sharedAt.toISOString(), channel: "SOCIAL" as const, state: "sent" as const,
                title: s.post.caption, detail: `${channelOf(s.channel)?.label ?? s.channel}${s.sharedByName ? ` · ${s.sharedByName}` : ""}`,
                href: `/office/campaigns/posts/${s.post.id}`,
            })),
        ];

        // The automatic due-reminder run: one "due" marker per remaining sending day in range.
        if (settings.enabled) {
            const today = istDate(new Date());
            const preview = await previewDueReminders();
            for (let i = 0; i < days; i++) {
                const date = istDate(new Date(from.getTime() + i * DAY_MS + DAY_MS / 2));
                if (date < today || (date === today && preview.ranToday)) continue;
                if (settings.skipDays.includes(new Date(`${date}T12:00:00+05:30`).getUTCDay())) continue;
                const reach = date === today ? preview.list.filter((p) => !p.overCap).length : null;
                items.push({
                    id: `run${date}`, at: new Date(`${date}T${settings.sendTime}:00+05:30`).toISOString(), channel: "WHATSAPP", state: "due",
                    title: "Automatic due reminders", detail: reach == null ? "Who is decided on the day" : `${reach} customers`, href: "/office/crm/due-reminders",
                });
            }
        }

        const inRange = (d: Date) => d >= from && d < to;

        // Past job runs: failures always, otherwise only runs that did something.
        for (const r of runs) {
            if (r.ok && !didSomething(r.note) && !["backup", "stockCheck", "dbCopy"].includes(r.job)) continue;
            items.push({
                id: `j${r.id}`, at: r.startedAt.toISOString(), channel: "SYSTEM", state: r.ok ? "sent" : "failed",
                title: JOB_LABEL[r.job] ?? r.job, detail: (r.note ?? "").slice(0, 160), href: null,
            });
        }

        // Daily jobs ahead: one marker per day in range, still to come.
        for (const j of SCHEDULED_JOBS) {
            if (j.schedule.kind !== "daily") continue;
            for (let i = 0; i <= days; i++) {
                const date = istDate(new Date(from.getTime() + i * DAY_MS + DAY_MS / 2));
                const at = new Date(`${date}T${String(j.schedule.hh).padStart(2, "0")}:${String(j.schedule.mm).padStart(2, "0")}:00+05:30`);
                if (at <= now || !inRange(at)) continue;
                items.push({ id: `d${j.key}${date}`, at: at.toISOString(), channel: "SYSTEM", state: "due", title: j.label, detail: j.does, href: j.href ?? null });
            }
        }

        // Recurring tasks at the run that makes them (due date less lead days).
        for (const r of recurrences) {
            const dueAt = nextDueAt(r);
            if (!dueAt) continue;
            const at = runAtOrAfter(addInterval(dueAt, "day", -r.leadDays), now);
            if (!inRange(at)) continue;
            items.push({
                id: `t${r.id}`, at: at.toISOString(), channel: "TASKS", state: "due",
                title: `Task made: ${r.title}`, detail: `Due ${dueAt.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" })}`, href: "/office/administration/recurring",
            });
        }

        // Tickets at the run that auto-moves them (unless the customer writes first).
        const lastAt = to.getTime();
        await Promise.all(rules.map(async (rule) => {
            const ms = rule.autoMoveAfterDays! * DAY_MS;
            const ts = await prisma.ticket.findMany({
                where: { status: rule.id, statusEnteredAt: { lt: new Date(lastAt - ms) } },
                select: { id: true, title: true, statusEnteredAt: true },
                take: 200,
            });
            for (const t of ts) {
                if (!t.statusEnteredAt) continue;
                const at = runAtOrAfter(new Date(t.statusEnteredAt.getTime() + ms), now);
                if (!inRange(at)) continue;
                items.push({
                    id: `m${t.id}`, at: at.toISOString(), channel: "TASKS", state: "due",
                    title: `Ticket #${t.id}${t.title ? ` ${t.title}` : ""}`, detail: `Auto-moves ${rule.label} → ${rule.autoMoveTo?.label ?? "?"}`, href: `/office/repairing/tickets/${t.id}`,
                });
            }
        }));

        // What the counters left queued goes at the next run.
        if (pushes + queuedEmails > 0) {
            const at = runAtOrAfter(now, now);
            if (inRange(at)) {
                items.push({
                    id: "queue", at: at.toISOString(), channel: "SYSTEM", state: "due", title: "Counter queue",
                    detail: [pushes && `${pushes} app notification${pushes === 1 ? "" : "s"}`, queuedEmails && `${queuedEmails} email${queuedEmails === 1 ? "" : "s"}`].filter(Boolean).join(" · "), href: null,
                });
            }
        }

        items.sort((a, b) => a.at.localeCompare(b.at));
        return NextResponse.json({ from: fromDate, days, items });
    } catch (e) {
        return handleApiError(e, "Failed to load the timeline");
    }
}
