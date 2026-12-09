import "server-only";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { IS_COUNTER_PC } from "@/shared/lib/prisma/counterMode";
import { phoneMatchKey } from "@/shared/lib/format/phone";
import { COMPANY_DETAILS } from "@/shared/lib/constants/companyDetails";
import {
    AUTOMATION_LOOKBACK_DAYS,
    AUTOMATION_REVIEW_GAP_DAYS,
    AUTOMATION_RUN_LIMIT,
    AUTOMATION_SEND_FROM_HOUR,
    AUTOMATION_SEND_UNTIL_HOUR,
    AUTOMATION_WEEKLY_CAP,
    AUTOMATION_WIN_BACK_DAYS,
    AUTOMATION_WIN_BACK_UNTIL_DAYS,
} from "@/shared/lib/constants/campaigns";
import { sendPushToPerson } from "@/shared/lib/push/sendPush";
import { WA_APP_LINK, isCustomKind, type WaFieldValues } from "@/shared/lib/whatsapp/billTemplates";
import { conversationNumberId, isTemplateApiConfigured, sendBillTemplate } from "@/shared/lib/whatsapp/metaTemplates";
import { getApprovedWaTemplate } from "@/shared/lib/whatsapp/waTemplateStore";
import { REMINDER_MAX_AGE_DAYS, SHOP_APP_URL, isEmailAnyKind, isMarketingKind, type EmailFieldValues } from "@/shared/lib/email/emailTemplates";
import { listEmailTemplates } from "@/shared/lib/email/emailTemplateStore";
import { sendTemplatedEmail } from "@/shared/lib/email/notifyEmail";
import { cartValues, type CartLine } from "@/shared/lib/email/emailReminders";
import { campaignBody } from "./campaign";
import { salesWhere } from "./audienceSources";
import { marketingTemplates } from "./waBroadcastServer";
import {
    AUTOMATION_INFO,
    AUTOMATION_KEYS,
    AUTOMATION_REF,
    type AutomationKey,
    type AutomationPreview,
    type AutomationRule,
    type AutomationStep,
} from "./automation";

// Campaigns → Automations: what each rule picks, the safety checks, and the
// send. The page's dry run and the communications job call the SAME `plan()`,
// so the counts staff see are what the job would send.
//
// A rule finds its events (a bill, a first bill, a lapse, a cart) with the
// time each happened; every step goes `afterHours` after that time, on its
// own (steps never wait for each other). A step whose time passed more than
// LOOKBACK days ago is left alone — a rule switched on late never sends stale
// messages.

const DAY = 86_400_000;
const HOUR = 3_600_000;

/** The India date today as the @db.Date value Postgres stores (UTC midnight). */
function istToday(now: Date): Date {
    const ymd = now.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    return new Date(`${ymd}T00:00:00Z`);
}

/** A @db.Date (UTC midnight of an India date) as the start of that India day. */
const istDayStart = (d: Date) => new Date(d.getTime() - 5.5 * HOUR);

export function inQuietHours(now = new Date()): boolean {
    const hour = Number(now.toLocaleString("en-GB", { hour: "2-digit", hour12: false, timeZone: "Asia/Kolkata" }));
    return hour < AUTOMATION_SEND_FROM_HOUR || hour >= AUTOMATION_SEND_UNTIL_HOUR;
}

const STEP_SELECT = {
    id: true,
    afterHours: true,
    channel: true,
    title: true,
    body: true,
    url: true,
    couponId: true,
    waTemplateKind: true,
    emailTemplateKind: true,
} as const;

const asChannel = (c: string): AutomationStep["channel"] => (c === "WHATSAPP" || c === "EMAIL" ? c : "PUSH");

/** Every rule as saved; a never-saved rule comes with its starting steps (off, not saved). */
export async function listAutomationRules(): Promise<AutomationRule[]> {
    const [rows, steps] = await Promise.all([
        prisma.campaignAutomation.findMany(),
        prisma.campaignAutomationStep.findMany({ select: { ...STEP_SELECT, key: true }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] }),
    ]);
    return AUTOMATION_KEYS.map((key) => {
        const r = rows.find((x) => x.key === key);
        if (!r) return { key, enabled: false, steps: AUTOMATION_INFO[key].defaults.map((s) => ({ ...s, id: null })), updatedAt: null };
        return {
            key,
            enabled: r.enabled,
            steps: steps.filter((s) => s.key === key).map(({ key: _k, ...s }) => ({ ...s, channel: asChannel(s.channel) })),
            updatedAt: r.updatedAt.toISOString(),
        };
    });
}

/** Save a rule and its steps in one go. Steps keep their ids (the sent-log points at them); missing ones are removed. */
export async function saveAutomationRule(rule: { key: AutomationKey; enabled: boolean; steps: AutomationStep[] }, userId: number): Promise<void> {
    await prisma.$transaction(async (tx) => {
        await tx.campaignAutomation.upsert({
            where: { key: rule.key },
            create: { key: rule.key, enabled: rule.enabled, updatedById: userId },
            update: { enabled: rule.enabled, updatedById: userId },
        });
        const keep = rule.steps.flatMap((s) => (s.id ? [s.id] : []));
        await tx.campaignAutomationStep.deleteMany({ where: { key: rule.key, id: { notIn: keep } } });
        for (const [i, s] of rule.steps.entries()) {
            const data = {
                sortOrder: i,
                afterHours: s.afterHours,
                channel: s.channel,
                title: s.title,
                body: s.body,
                url: s.url || null,
                couponId: s.couponId,
                waTemplateKind: s.waTemplateKind,
                emailTemplateKind: s.emailTemplateKind,
            };
            if (s.id) await tx.campaignAutomationStep.updateMany({ where: { id: s.id, key: rule.key }, data });
            else await tx.campaignAutomationStep.create({ data: { key: rule.key, ...data } });
        }
    });
}

/** One event: who, which (the sent-log's eventRef), when it happened. `cart` for the cart email's words. */
type Event = { personId: number; eventRef: string; at: Date; cart?: CartLine[] };

/** Posted customer sales dated from `from` up to (not on) `to`. */
function salesBetween(from: Date, to: Date | null) {
    const w = salesWhere({});
    return { ...w, universalVoucher: { ...(w.universalVoucher as object), date: { gte: from, ...(to ? { lt: to } : {}) } } };
}

/** The events of a rule from `since` on, one per customer (the newest). */
async function events(key: AutomationKey, now: Date, since: Date): Promise<Event[]> {
    const today = istToday(now);
    if (key === "REVIEW_REQUEST") {
        const rows = await prisma.voucherDetail.findMany({
            where: salesBetween(istToday(since), null),
            select: { id: true, partyId: true, universalVoucher: { select: { date: true } } },
            orderBy: { id: "desc" },
        });
        return oneEach(rows.flatMap((r) => (r.universalVoucher ? [{ personId: r.partyId!, eventRef: `bill:${r.id}`, at: istDayStart(r.universalVoucher.date) }] : [])));
    }
    if (key === "WELCOME") {
        // Customers whose first ever bill falls on or after `since`.
        const recent = await prisma.voucherDetail.findMany({
            where: salesBetween(istToday(since), null),
            select: { partyId: true, universalVoucher: { select: { date: true } } },
        });
        const first = new Map<number, Date>();
        for (const r of recent) {
            if (!r.universalVoucher) continue;
            const d = r.universalVoucher.date;
            if (!first.has(r.partyId!) || d < first.get(r.partyId!)!) first.set(r.partyId!, d);
        }
        if (!first.size) return [];
        const older = await prisma.voucherDetail.findMany({
            where: { ...salesWhere({ before: istToday(since) }), partyId: { in: [...first.keys()] } },
            select: { partyId: true },
            distinct: ["partyId"],
        });
        for (const r of older) first.delete(r.partyId!);
        return [...first].map(([personId, d]) => ({ personId, eventRef: "first", at: istDayStart(d) }));
    }
    if (key === "WIN_BACK") {
        // The last bill 90–120 days ago; the event is that bill (once per gap),
        // its time the day the customer reaches 90 days without one.
        const last = await prisma.voucherDetail.groupBy({ by: ["partyId"], where: salesWhere({ days: AUTOMATION_WIN_BACK_UNTIL_DAYS }), _max: { id: true } });
        if (!last.length) return [];
        const [recent, dates] = await Promise.all([
            prisma.voucherDetail.findMany({ where: salesWhere({ days: AUTOMATION_WIN_BACK_DAYS }), select: { partyId: true }, distinct: ["partyId"] }),
            prisma.voucherDetail.findMany({ where: { id: { in: last.map((r) => r._max.id!) } }, select: { id: true, universalVoucher: { select: { date: true } } } }),
        ]);
        const active = new Set(recent.map((r) => r.partyId));
        const dateOf = new Map(dates.flatMap((d) => (d.universalVoucher ? [[d.id, d.universalVoucher.date] as const] : [])));
        return last
            .filter((r) => !active.has(r.partyId) && dateOf.has(r._max.id!))
            .map((r) => ({ personId: r.partyId!, eventRef: `lastbill:${r._max.id}`, at: new Date(istDayStart(dateOf.get(r._max.id!)!).getTime() + AUTOMATION_WIN_BACK_DAYS * DAY) }))
            .filter((e) => e.at <= now && e.at.getTime() >= today.getTime() - (AUTOMATION_WIN_BACK_UNTIL_DAYS - AUTOMATION_WIN_BACK_DAYS) * DAY);
    }
    // ABANDONED_CART: a signed-in customer's cart. An ordered or emptied cart is
    // deleted, so its next steps never go; a changed cart moves updatedAt — a new
    // event, steps from the start. Never older than REMINDER_MAX_AGE_DAYS.
    const oldest = new Date(Math.max(since.getTime(), now.getTime() - REMINDER_MAX_AGE_DAYS * DAY));
    const carts = await prisma.shopCart.findMany({ where: { updatedAt: { gt: oldest, lte: now } }, select: { id: true, personId: true, lines: true, updatedAt: true } });
    return carts.map((c) => ({ personId: c.personId, eventRef: `cart:${c.id}:${c.updatedAt.getTime()}`, at: c.updatedAt, cart: c.lines as CartLine[] }));
}

function oneEach(list: Event[]): Event[] {
    const seen = new Set<number>();
    return list.filter((e) => (seen.has(e.personId) ? false : (seen.add(e.personId), true)));
}

type Target = Event & { name: string; phone: string | null; emails: EmailRow[] };
type EmailRow = { email: string; isPrimary: boolean; verifiedAt: Date | null };
type StepPlan = { step: AutomationStep; preview: AutomationPreview; targets: Target[] };

/** Ready-to-send lists shared by every step of one run. */
type Ctx = {
    now: Date;
    /** Per customer, the events (rule|eventRef) that used up their week — steps of one event count once. */
    week: Map<number, Set<string>>;
    waKinds: string[];
    emailKinds: string[];
};

const usesWeek = (ctx: Ctx, personId: number, ev: string) => {
    const s = ctx.week.get(personId);
    return !s?.has(ev) && (s?.size ?? 0) >= AUTOMATION_WEEKLY_CAP;
};

/** Why a step cannot send now, or null. */
function blockedReason(rule: AutomationRule, step: AutomationStep, ctx: Ctx): string | null {
    if (!rule.enabled) return "Switched off";
    if (step.id == null) return "Not saved yet";
    if (inQuietHours(ctx.now)) return `Quiet hours — sends between ${AUTOMATION_SEND_FROM_HOUR}:00 and ${AUTOMATION_SEND_UNTIL_HOUR}:00`;
    if (step.channel === "WHATSAPP" && !(step.waTemplateKind && ctx.waKinds.includes(step.waTemplateKind))) return "No approved WhatsApp marketing template picked";
    if (step.channel === "EMAIL" && !(step.emailTemplateKind && ctx.emailKinds.includes(step.emailTemplateKind))) return "No email template picked, or it is switched off";
    if (step.channel === "PUSH" && !step.title.trim()) return "No title";
    return null;
}

/**
 * Who each step of a rule would message now: events whose time for the step
 * came within the last LOOKBACK days, less customers who already got that
 * step for that event (or any review request in 90 days), offers opt-outs on
 * the step's channel, the weekly cap, and customers the channel cannot reach.
 */
async function planRule(rule: AutomationRule, ctx: Ctx): Promise<StepPlan[]> {
    const { now } = ctx;
    if (!rule.steps.length) return [];
    const longest = Math.max(...rule.steps.map((s) => s.afterHours));
    const since = new Date(now.getTime() - longest * HOUR - AUTOMATION_LOOKBACK_DAYS * DAY);
    const evs = await events(rule.key, now, since);
    const ids = [...new Set(evs.map((e) => e.personId))];

    const [done, people, optOuts, emailOut, pushers] = await Promise.all([
        ids.length
            ? prisma.campaignAutomationSend.findMany({
                  where: {
                      key: rule.key,
                      personId: { in: ids },
                      ...(rule.key === "REVIEW_REQUEST" ? { createdAt: { gte: new Date(now.getTime() - AUTOMATION_REVIEW_GAP_DAYS * DAY) } } : {}),
                  },
                  select: { personId: true, eventRef: true, stepId: true },
              })
            : [],
        ids.length
            ? prisma.person.findMany({
                  where: { id: { in: ids } },
                  select: {
                      id: true,
                      name: true,
                      phones: { select: { phone: true }, orderBy: [{ isPrimary: "desc" }, { id: "asc" }], take: 1 },
                      emails: { select: { email: true, isPrimary: true, verifiedAt: true } },
                  },
              })
            : [],
        prisma.marketingOptOut.findMany({ where: { channel: { in: ["WHATSAPP", "APP"] } }, select: { channel: true, key: true } }),
        prisma.emailOptOut.findMany({ select: { email: true } }),
        ids.length ? prisma.pushSubscription.findMany({ where: { personId: { in: ids } }, distinct: ["personId"], select: { personId: true } }) : [],
    ]);
    const sentStep = new Set(done.map((d) => `${d.personId}|${d.eventRef}|${d.stepId}`));
    const reviewedOther = new Set(done.map((d) => `${d.personId}|${d.eventRef}`));
    const reviewedAny = new Set(done.map((d) => d.personId));
    const stopped = new Set(optOuts.map((o) => `${o.channel}|${o.key}`));
    const emailStopped = new Set(emailOut.map((e) => e.email.toLowerCase()));
    const onApp = new Set(pushers.map((p) => p.personId));
    const byId = new Map(people.map((p) => [p.id, p]));

    return rule.steps.map((step) => {
        const preview: AutomationPreview = { key: rule.key, stepId: step.id, matched: 0, alreadySent: 0, optedOut: 0, capped: 0, unreachable: 0, willSend: 0, sample: [], blocked: blockedReason(rule, step, ctx) };
        const targets: Target[] = [];
        for (const e of evs) {
            const due = e.at.getTime() + step.afterHours * HOUR;
            if (due > now.getTime() || due < now.getTime() - AUTOMATION_LOOKBACK_DAYS * DAY) continue;
            preview.matched++;
            const already =
                sentStep.has(`${e.personId}|${e.eventRef}|${step.id}`) ||
                // A review request goes once in 90 days: another bill's request counts.
                (rule.key === "REVIEW_REQUEST" && reviewedAny.has(e.personId) && !reviewedOther.has(`${e.personId}|${e.eventRef}`));
            if (already) {
                preview.alreadySent++;
                continue;
            }
            const p = byId.get(e.personId);
            const phone = phoneMatchKey(p?.phones[0]?.phone);
            const email = p?.emails.filter((x) => x.verifiedAt).sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary))[0]?.email.toLowerCase() ?? null;
            const reach = step.channel === "WHATSAPP" ? phone : step.channel === "EMAIL" ? email : p && onApp.has(e.personId) ? String(e.personId) : null;
            if (!p || !reach) {
                preview.unreachable++;
                continue;
            }
            const out = step.channel === "EMAIL" ? emailStopped.has(reach) : stopped.has(`${step.channel === "WHATSAPP" ? "WHATSAPP" : "APP"}|${reach}`);
            if (out) {
                preview.optedOut++;
                continue;
            }
            const ev = `${rule.key}|${e.eventRef}`;
            if (usesWeek(ctx, e.personId, ev)) {
                preview.capped++;
                continue;
            }
            if (targets.length >= AUTOMATION_RUN_LIMIT) continue;
            targets.push({ ...e, name: p.name, phone, emails: p.emails });
            // Only a step that will really send uses up the customer's week.
            if (!preview.blocked) ctx.week.set(e.personId, (ctx.week.get(e.personId) ?? new Set()).add(ev));
        }
        preview.willSend = targets.length;
        preview.sample = targets.slice(0, 5).map((t) => t.name);
        return { step, preview, targets };
    });
}

async function makeCtx(now: Date): Promise<Ctx> {
    const [rows, waReady, emails] = await Promise.all([
        prisma.campaignAutomationSend.findMany({
            where: { createdAt: { gte: new Date(now.getTime() - 7 * DAY) }, status: { not: "FAILED" } },
            select: { personId: true, key: true, eventRef: true },
        }),
        isTemplateApiConfigured(),
        listEmailTemplates(),
    ]);
    const week = new Map<number, Set<string>>();
    for (const r of rows) week.set(r.personId, (week.get(r.personId) ?? new Set()).add(`${r.key}|${r.eventRef}`));
    const waKinds = waReady ? (await marketingTemplates()).map((t) => t.kind) : [];
    return { now, week, waKinds, emailKinds: emails.filter((t) => t.enabled && isMarketingKind(t.kind)).map((t) => t.kind) };
}

async function plans(now: Date) {
    const [rules, ctx] = await Promise.all([listAutomationRules(), makeCtx(now)]);
    const out: { rule: AutomationRule; steps: StepPlan[] }[] = [];
    for (const rule of rules) out.push({ rule, steps: await planRule(rule, ctx) });
    return out;
}

/** The dry run: who each step would message now. Sends nothing, writes nothing. */
export async function previewAutomations(now = new Date()): Promise<AutomationPreview[]> {
    return (await plans(now)).flatMap((p) => p.steps.map((s) => s.preview));
}

/**
 * The communications job's step: send what every switched-on rule has due.
 * Each message's sent-log row is created first (unique per rule, customer,
 * event and step) — a racing run gets a clash and skips — then sent, then
 * marked. Never throws for one customer; returns how many went per rule.
 */
export async function runAutomations(now = new Date()): Promise<Record<string, number | string>> {
    if (IS_COUNTER_PC) return { skipped: "counter" };
    if (inQuietHours(now)) return { skipped: "quiet hours" };
    const out: Record<string, number | string> = {};
    for (const { rule, steps } of await plans(now)) {
        if (!rule.enabled) continue;
        let sent = 0;
        for (const s of steps) if (!s.preview.blocked) sent += await sendStep(rule.key, s.step, s.targets);
        out[rule.key] = sent;
    }
    return out;
}

async function sendStep(key: AutomationKey, step: AutomationStep, targets: Target[]): Promise<number> {
    if (!targets.length || step.id == null) return 0;
    const coupon = step.couponId ? await prisma.coupon.findFirst({ where: { id: step.couponId, isActive: true }, select: { code: true } }) : null;
    const wa = step.channel === "WHATSAPP" && step.waTemplateKind && isCustomKind(step.waTemplateKind) ? await getApprovedWaTemplate(step.waTemplateKind) : null;
    if (step.channel === "WHATSAPP" && !wa) return 0;
    const emailKind = step.channel === "EMAIL" && step.emailTemplateKind && isEmailAnyKind(step.emailTemplateKind) ? step.emailTemplateKind : null;
    if (step.channel === "EMAIL" && !emailKind) return 0;
    const billsNumber = step.channel === "WHATSAPP" ? ((await conversationNumberId()) ?? null) : null;
    let sent = 0;
    for (const t of targets) {
        const claim = await prisma.campaignAutomationSend
            .create({ data: { key, personId: t.personId, eventRef: t.eventRef, stepId: step.id, channel: step.channel }, select: { id: true } })
            .catch(() => null); // unique clash = another run has it
        if (!claim) continue;
        try {
            if (step.channel === "PUSH") {
                const r = await sendPushToPerson(t.personId, {
                    title: step.title,
                    body: campaignBody(step.body, coupon?.code ?? null),
                    url: step.url || "/",
                    tag: `automation-${key}`,
                    refType: AUTOMATION_REF,
                    refId: key,
                });
                if (!r.reached) throw new Error(`push ${r.status}`);
            } else if (step.channel === "WHATSAPP") {
                const values = { customer: t.name.trim() || "Customer", shop: COMPANY_DETAILS.brandName, app: WA_APP_LINK } as WaFieldValues;
                const externalId = await sendBillTemplate({ mobile10: t.phone!, name: wa!.name, approved: wa!.draft, values, linkCode: "" });
                await prisma.message.create({
                    data: { channel: "WHATSAPP", direction: "OUT", phone: t.phone!, address: t.phone!, kind: "template", body: wa!.draft.body, billKind: AUTOMATION_REF, businessNumberId: billsNumber, externalId, status: "sent", occurredAt: new Date() },
                });
            } else {
                const base: EmailFieldValues = { customer: t.name, shop: COMPANY_DETAILS.brandName, app: SHOP_APP_URL, link: COMPANY_DETAILS.sites.shop };
                // EmailNotification's own claim is keyed by this send's log row, so it never blocks another step.
                const r = await sendTemplatedEmail({
                    kind: emailKind!,
                    refId: claim.id,
                    claimKind: `${AUTOMATION_REF}:${key}`,
                    emails: t.emails,
                    values: t.cart ? async () => ({ ...base, ...(await cartValues(t.name, t.cart!)) }) : base,
                });
                if (r.status !== "sent") throw new Error(`email ${"reason" in r ? r.reason : r.status}`);
            }
            await prisma.campaignAutomationSend.update({ where: { id: claim.id }, data: { status: "SENT" } });
            sent++;
        } catch (e) {
            const error = (e instanceof Error ? e.message : String(e)).slice(0, 500);
            // FAILED stays in the log: the step is not retried (no double message on a flaky send).
            await prisma.campaignAutomationSend.update({ where: { id: claim.id }, data: { status: "FAILED", error } }).catch(() => {});
        }
    }
    return sent;
}

/** Per step: messages sent and failed in the last 30 days. */
export async function automationStats(): Promise<Record<string, { sent: number; failed: number }>> {
    const rows = await prisma.campaignAutomationSend.groupBy({
        by: ["stepId", "status"],
        where: { createdAt: { gte: new Date(Date.now() - 30 * DAY) } },
        _count: { _all: true },
    });
    const out: Record<string, { sent: number; failed: number }> = {};
    for (const r of rows) {
        out[r.stepId] ??= { sent: 0, failed: 0 };
        if (r.status === "SENT") out[r.stepId].sent += r._count._all;
        if (r.status === "FAILED") out[r.stepId].failed += r._count._all;
    }
    return out;
}
