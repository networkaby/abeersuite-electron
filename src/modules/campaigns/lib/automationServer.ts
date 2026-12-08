import "server-only";
import { prisma } from "@/shared/lib/prisma/prismaClient";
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
import { campaignBody } from "./campaign";
import { salesWhere } from "./audienceSources";
import { marketingTemplates } from "./waBroadcastServer";
import { AUTOMATION_INFO, AUTOMATION_KEYS, AUTOMATION_REF, type AutomationKey, type AutomationPreview, type AutomationRule } from "./automation";

// Campaigns → Automations: what each rule picks, the safety checks, and the
// send. The page's dry run and the communications job call the SAME `plan()`,
// so the counts staff see are what the job would send.

const DAY = 86_400_000;

/** The India date today as the @db.Date value Postgres stores (UTC midnight). */
function istToday(now: Date): Date {
    const ymd = now.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    return new Date(`${ymd}T00:00:00Z`);
}

export function inQuietHours(now = new Date()): boolean {
    const hour = Number(now.toLocaleString("en-GB", { hour: "2-digit", hour12: false, timeZone: "Asia/Kolkata" }));
    return hour < AUTOMATION_SEND_FROM_HOUR || hour >= AUTOMATION_SEND_UNTIL_HOUR;
}

/** Every rule as saved, a never-saved rule with its starting words (off). */
export async function listAutomationRules(): Promise<AutomationRule[]> {
    const rows = await prisma.campaignAutomation.findMany();
    return AUTOMATION_KEYS.map((key) => {
        const r = rows.find((x) => x.key === key);
        const d = AUTOMATION_INFO[key].defaults;
        return r
            ? { key, enabled: r.enabled, channel: r.channel === "WHATSAPP" ? "WHATSAPP" : "PUSH", title: r.title, body: r.body, url: r.url, couponId: r.couponId, waTemplateKind: r.waTemplateKind, updatedAt: r.updatedAt.toISOString() }
            : { key, enabled: false, channel: "PUSH", title: d.title, body: d.body, url: d.url, couponId: null, waTemplateKind: null, updatedAt: null };
    });
}

type Event = { personId: number; eventRef: string };

/** The customers each rule's event picked, one event per customer (the newest). */
async function events(key: AutomationKey, now: Date): Promise<Event[]> {
    const today = istToday(now);
    if (key === "REVIEW_REQUEST") {
        // Bills before today, at most LOOKBACK days back — "the day after a sale".
        const rows = await prisma.voucherDetail.findMany({
            where: salesBetween(new Date(today.getTime() - AUTOMATION_LOOKBACK_DAYS * DAY), today),
            select: { id: true, partyId: true },
            orderBy: { id: "desc" },
        });
        return oneEach(rows.map((r) => ({ personId: r.partyId!, eventRef: `bill:${r.id}` })));
    }
    if (key === "WELCOME") {
        // A first-ever bill within the last LOOKBACK days.
        const cut = new Date(today.getTime() - AUTOMATION_LOOKBACK_DAYS * DAY);
        const recent = await prisma.voucherDetail.findMany({
            where: salesBetween(cut, null),
            select: { partyId: true },
            distinct: ["partyId"],
        });
        const ids = recent.map((r) => r.partyId!);
        if (!ids.length) return [];
        const older = await prisma.voucherDetail.findMany({
            where: { ...salesWhere({ before: cut }), partyId: { in: ids } },
            select: { partyId: true },
            distinct: ["partyId"],
        });
        const old = new Set(older.map((r) => r.partyId));
        return ids.filter((id) => !old.has(id)).map((personId) => ({ personId, eventRef: "first" }));
    }
    // WIN_BACK: the last bill falls 90–120 days ago. The event is that bill, so a
    // customer who comes back and lapses again gets it again — never twice for one gap.
    const last = await prisma.voucherDetail.groupBy({ by: ["partyId"], where: salesWhere({ days: AUTOMATION_WIN_BACK_UNTIL_DAYS }), _max: { id: true } });
    if (!last.length) return [];
    const recentBuyers = new Set(
        (await prisma.voucherDetail.findMany({ where: salesWhere({ days: AUTOMATION_WIN_BACK_DAYS }), select: { partyId: true }, distinct: ["partyId"] })).map((r) => r.partyId),
    );
    return last.filter((r) => !recentBuyers.has(r.partyId)).map((r) => ({ personId: r.partyId!, eventRef: `lastbill:${r._max.id}` }));
}

/** Posted customer sales dated from `from` up to (not on) `to`. */
function salesBetween(from: Date, to: Date | null) {
    const w = salesWhere({});
    return { ...w, universalVoucher: { ...(w.universalVoucher as object), date: { gte: from, ...(to ? { lt: to } : {}) } } };
}

function oneEach(list: Event[]): Event[] {
    const seen = new Set<number>();
    return list.filter((e) => (seen.has(e.personId) ? false : (seen.add(e.personId), true)));
}

type Target = Event & { name: string; phone: string | null };
type Plan = { preview: AutomationPreview; targets: Target[] };

/**
 * Who a rule would message now: its events, less customers who already got it
 * for that event (or a review request in the last 90 days), offers opt-outs
 * on the rule's channel, the weekly cap (`usedThisWeek`, shared across rules in
 * one run), and customers the channel cannot reach (no app / no phone).
 */
async function plan(rule: AutomationRule, now: Date, usedThisWeek: Map<number, number>, waTemplates: string[]): Promise<Plan> {
    const preview: AutomationPreview = { key: rule.key, matched: 0, alreadySent: 0, optedOut: 0, capped: 0, unreachable: 0, willSend: 0, sample: [], blocked: null };
    const evs = await events(rule.key, now);
    if (!rule.enabled) preview.blocked = "Switched off";
    else if (inQuietHours(now)) preview.blocked = `Quiet hours — sends between ${AUTOMATION_SEND_FROM_HOUR}:00 and ${AUTOMATION_SEND_UNTIL_HOUR}:00`;
    else if (rule.channel === "WHATSAPP" && !(rule.waTemplateKind && waTemplates.includes(rule.waTemplateKind))) preview.blocked = "No approved WhatsApp marketing template picked";
    else if (rule.channel === "PUSH" && !rule.title.trim()) preview.blocked = "No title";
    preview.matched = evs.length;
    if (!evs.length) return { preview, targets: [] };
    const ids = evs.map((e) => e.personId);

    const [done, people, optOuts, pushers] = await Promise.all([
        prisma.campaignAutomationSend.findMany({
            where: {
                key: rule.key,
                personId: { in: ids },
                ...(rule.key === "REVIEW_REQUEST" ? { createdAt: { gte: new Date(now.getTime() - AUTOMATION_REVIEW_GAP_DAYS * DAY) } } : {}),
            },
            select: { personId: true, eventRef: true },
        }),
        prisma.person.findMany({
            where: { id: { in: ids } },
            select: { id: true, name: true, phones: { select: { phone: true }, orderBy: [{ isPrimary: "desc" }, { id: "asc" }], take: 1 } },
        }),
        prisma.marketingOptOut.findMany({ where: { channel: rule.channel === "WHATSAPP" ? "WHATSAPP" : "APP" }, select: { key: true } }),
        rule.channel === "PUSH" ? prisma.pushSubscription.findMany({ where: { personId: { in: ids } }, distinct: ["personId"], select: { personId: true } }) : [],
    ]);
    // A review request counts by customer (90-day gap); the others by event.
    const sent = new Set(done.map((d) => (rule.key === "REVIEW_REQUEST" ? `${d.personId}` : `${d.personId}|${d.eventRef}`)));
    const stopped = new Set(optOuts.map((o) => o.key));
    const onApp = new Set(pushers.map((p) => p.personId));
    const byId = new Map(people.map((p) => [p.id, p]));

    const targets: Target[] = [];
    for (const e of evs) {
        if (sent.has(rule.key === "REVIEW_REQUEST" ? `${e.personId}` : `${e.personId}|${e.eventRef}`)) {
            preview.alreadySent++;
            continue;
        }
        const p = byId.get(e.personId);
        const phone = phoneMatchKey(p?.phones[0]?.phone);
        const optKey = rule.channel === "WHATSAPP" ? phone : String(e.personId);
        if (!p || (rule.channel === "WHATSAPP" ? !phone : !onApp.has(e.personId))) {
            preview.unreachable++;
            continue;
        }
        if (optKey && stopped.has(optKey)) {
            preview.optedOut++;
            continue;
        }
        if ((usedThisWeek.get(e.personId) ?? 0) >= AUTOMATION_WEEKLY_CAP) {
            preview.capped++;
            continue;
        }
        if (targets.length >= AUTOMATION_RUN_LIMIT) continue;
        targets.push({ ...e, name: p.name, phone });
        // Only a rule that will really send uses up the customer's week.
        if (!preview.blocked) usedThisWeek.set(e.personId, (usedThisWeek.get(e.personId) ?? 0) + 1);
    }
    preview.willSend = targets.length;
    preview.sample = targets.slice(0, 5).map((t) => t.name);

    return { preview, targets };
}

/** Automatic messages each customer got in the last 7 days (the weekly cap's count). */
async function weekCounts(now: Date): Promise<Map<number, number>> {
    const rows = await prisma.campaignAutomationSend.groupBy({
        by: ["personId"],
        where: { createdAt: { gte: new Date(now.getTime() - 7 * DAY) }, status: { not: "FAILED" } },
        _count: { _all: true },
    });
    return new Map(rows.map((r) => [r.personId, r._count._all]));
}

async function plans(now: Date) {
    const [rules, used, waReady] = await Promise.all([listAutomationRules(), weekCounts(now), isTemplateApiConfigured()]);
    const wa = waReady ? (await marketingTemplates()).map((t) => t.kind) : [];
    const out: { rule: AutomationRule; plan: Plan }[] = [];
    for (const rule of rules) out.push({ rule, plan: await plan(rule, now, used, wa) });
    return out;
}

/** The dry run: who each rule would message now. Sends nothing, writes nothing. */
export async function previewAutomations(now = new Date()): Promise<AutomationPreview[]> {
    return (await plans(now)).map((p) => p.plan.preview);
}

/**
 * The communications job's step: send what every switched-on rule has due.
 * Each message's sent-log row is created first (unique per rule, customer and
 * event) — a racing run gets a clash and skips — then sent, then marked.
 * Never throws for one customer; returns how many went per rule.
 */
export async function runAutomations(now = new Date()): Promise<Record<string, number | string>> {
    if (inQuietHours(now)) return { skipped: "quiet hours" };
    const out: Record<string, number | string> = {};
    for (const { rule, plan: p } of await plans(now)) {
        if (p.preview.blocked) {
            if (rule.enabled) out[rule.key] = p.preview.blocked;
            continue;
        }
        out[rule.key] = await sendRule(rule, p.targets);
    }
    return out;
}

async function sendRule(rule: AutomationRule, targets: Target[]): Promise<number> {
    const coupon = rule.couponId ? await prisma.coupon.findFirst({ where: { id: rule.couponId, isActive: true }, select: { code: true } }) : null;
    const tpl = rule.channel === "WHATSAPP" && rule.waTemplateKind && isCustomKind(rule.waTemplateKind) ? await getApprovedWaTemplate(rule.waTemplateKind) : null;
    if (rule.channel === "WHATSAPP" && !tpl) return 0;
    const billsNumber = rule.channel === "WHATSAPP" ? ((await conversationNumberId()) ?? null) : null;
    let sent = 0;
    for (const t of targets) {
        const claim = await prisma.campaignAutomationSend
            .create({ data: { key: rule.key, personId: t.personId, eventRef: t.eventRef, channel: rule.channel }, select: { id: true } })
            .catch(() => null); // unique clash = another run has it
        if (!claim) continue;
        try {
            if (rule.channel === "PUSH") {
                const r = await sendPushToPerson(t.personId, {
                    title: rule.title,
                    body: campaignBody(rule.body, coupon?.code ?? null),
                    url: rule.url || "/",
                    tag: `automation-${rule.key}`,
                    refType: AUTOMATION_REF,
                    refId: rule.key,
                });
                if (!r.reached) throw new Error(`push ${r.status ?? "not reached"}`);
            } else {
                const values = { customer: t.name.trim() || "Customer", shop: COMPANY_DETAILS.brandName, app: WA_APP_LINK } as WaFieldValues;
                const externalId = await sendBillTemplate({ mobile10: t.phone!, name: tpl!.name, approved: tpl!.draft, values, linkCode: "" });
                await prisma.message.create({
                    data: { channel: "WHATSAPP", direction: "OUT", phone: t.phone!, address: t.phone!, kind: "template", body: tpl!.draft.body, billKind: AUTOMATION_REF, businessNumberId: billsNumber, externalId, status: "sent", occurredAt: new Date() },
                });
            }
            await prisma.campaignAutomationSend.update({ where: { id: claim.id }, data: { status: "SENT" } });
            sent++;
        } catch (e) {
            const error = (e instanceof Error ? e.message : String(e)).slice(0, 500);
            // FAILED stays in the log: the event is not retried (no double message on a flaky send).
            await prisma.campaignAutomationSend.update({ where: { id: claim.id }, data: { status: "FAILED", error } }).catch(() => {});
        }
    }
    return sent;
}

/** Per rule: messages sent and failed in the last 30 days. */
export async function automationStats(): Promise<Record<string, { sent: number; failed: number }>> {
    const rows = await prisma.campaignAutomationSend.groupBy({
        by: ["key", "status"],
        where: { createdAt: { gte: new Date(Date.now() - 30 * DAY) } },
        _count: { _all: true },
    });
    const out: Record<string, { sent: number; failed: number }> = {};
    for (const r of rows) {
        out[r.key] ??= { sent: 0, failed: 0 };
        if (r.status === "SENT") out[r.key].sent += r._count._all;
        if (r.status === "FAILED") out[r.key].failed += r._count._all;
    }
    return out;
}
