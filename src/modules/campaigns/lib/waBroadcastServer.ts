import "server-only";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { phoneMatchKey } from "@/shared/lib/format/phone";
import { COMPANY_DETAILS } from "@/shared/lib/constants/companyDetails";
import { WA_BROADCAST_BATCH, WA_MARKETING_RATE_RUPEES } from "@/shared/lib/constants/campaigns";
import { EMPTY_RULES } from "@/modules/campaigns/lib/audience";
import { resolveAudience, resolveRules } from "@/modules/campaigns/lib/audienceServer";
import { appOptedOutPersonIds } from "@/shared/lib/consent/marketingOptOut";
import { REPLY_WINDOW_MS } from "@/modules/message/lib/customerMessages";
import { WA_APP_LINK, fillBody, isCustomKind, type WaFieldValues } from "@/shared/lib/whatsapp/billTemplates";
import { conversationNumberId, sendBillTemplate, sendTextMessage } from "@/shared/lib/whatsapp/metaTemplates";
import { getApprovedWaTemplate, listWaTemplates } from "@/shared/lib/whatsapp/waTemplateStore";
import { WA_BROADCAST_REF, type WaBroadcastCount, type WaBroadcastStats, type WaMarketingTemplate } from "./waBroadcast";

/** Approved MARKETING custom templates, switched on — what a broadcast may send. */
export async function marketingTemplates(): Promise<WaMarketingTemplate[]> {
    const all = await listWaTemplates();
    return all
        .filter((t) => isCustomKind(t.kind) && t.name != null && t.category === "MARKETING" && t.enabled && t.approved)
        .map((t) => ({ kind: t.kind, name: t.name!, body: t.approved!.body, appButton: t.approved!.appButton }));
}

type Recipient = { personId: number; name: string; phone: string; windowFrom: string | null };

/**
 * Everyone a broadcast goes to, one message per phone: the audience (or every
 * active customer with a phone), each person's primary phone, less WhatsApp
 * opt-outs and — when asked — customers who get app notifications. `windowFrom`
 * is our number a free text goes from when the customer wrote in the last 24 h.
 */
async function recipients(audienceId: number | null, skipAppUsers: boolean) {
    const ids = audienceId ? await resolveAudience(audienceId) : await resolveRules({ ...EMPTY_RULES, reach: { ...EMPTY_RULES.reach, phone: true } });
    const people = ids.length
        ? await prisma.person.findMany({
              where: { id: { in: ids } },
              select: { id: true, name: true, phones: { select: { phone: true }, orderBy: [{ isPrimary: "desc" }, { id: "asc" }], take: 1 } },
          })
        : [];
    const [optOuts, pushers, appOff, recent] = await Promise.all([
        prisma.marketingOptOut.findMany({ where: { channel: "WHATSAPP" }, select: { key: true } }),
        skipAppUsers ? prisma.pushSubscription.findMany({ distinct: ["personId"], select: { personId: true } }) : [],
        skipAppUsers ? appOptedOutPersonIds() : new Set<number>(),
        prisma.message.findMany({
            where: { direction: "IN", occurredAt: { gt: new Date(Date.now() - REPLY_WINDOW_MS) }, phone: { not: null } },
            select: { phone: true, businessNumberId: true },
            orderBy: { occurredAt: "desc" },
        }),
    ]);
    const stopped = new Set(optOuts.map((o) => o.key));
    // A customer who switched app offers off is not "on the app" for offers — WhatsApp may still reach them.
    const onApp = new Set(pushers.map((p) => p.personId).filter((id) => !appOff.has(id)));
    const window = new Map<string, string | null>();
    for (const m of recent) if (!window.has(m.phone!)) window.set(m.phone!, m.businessNumberId);

    const out: Recipient[] = [];
    const seen = new Set<string>();
    let optedOut = 0;
    let app = 0;
    let customers = 0;
    for (const p of people) {
        const phone = phoneMatchKey(p.phones[0]?.phone);
        if (!phone || seen.has(phone)) continue;
        seen.add(phone);
        customers++;
        if (stopped.has(phone)) {
            optedOut++;
            continue;
        }
        if (onApp.has(p.id)) {
            app++;
            continue;
        }
        // "" = inside the window, number unknown (old row) — the main number answers.
        out.push({ personId: p.id, name: p.name, phone, windowFrom: window.has(phone) ? (window.get(phone) ?? "") : null });
    }
    return { list: out, customers, optedOut, onApp: app };
}

/** How many a broadcast would reach now, and what it would cost. */
export async function countWaBroadcast(audienceId: number | null, skipAppUsers: boolean): Promise<WaBroadcastCount> {
    const r = await recipients(audienceId, skipAppUsers);
    const free = r.list.filter((x) => x.windowFrom != null).length;
    const paid = r.list.length - free;
    return { customers: r.customers, optedOut: r.optedOut, onApp: r.onApp, free, paid, cost: Math.round(paid * WA_MARKETING_RATE_RUPEES * 100) / 100 };
}

/** The words one customer gets. */
const valuesFor = (name: string): WaFieldValues =>
    ({ customer: name.trim() || "Customer", shop: COMPANY_DETAILS.brandName, app: WA_APP_LINK }) as WaFieldValues;

/**
 * Send one broadcast (already marked SENT, so it never goes twice). Inside the
 * 24-hour window the approved words go as plain text from the number the
 * customer wrote to — free; everyone else gets the template. Every message is
 * kept on Message (billKind CAMPAIGN) so the customer's chat shows it and the
 * delivered / read ticks come back on it. Never throws.
 */
export async function sendWaBroadcast(id: number): Promise<void> {
    try {
        const c = await prisma.campaign.findUnique({ where: { id }, select: { waTemplateKind: true, audienceId: true, skipAppUsers: true } });
        if (!c?.waTemplateKind || !isCustomKind(c.waTemplateKind)) return;
        const tpl = await getApprovedWaTemplate(c.waTemplateKind);
        if (!tpl) {
            console.error("[wa-broadcast] template no longer approved", id, c.waTemplateKind);
            return;
        }
        const { list } = await recipients(c.audienceId, c.skipAppUsers);
        const billsNumber = (await conversationNumberId()) ?? null;
        const one = async (r: Recipient) => {
            const values = valuesFor(r.name);
            let text = fillBody(tpl.draft.body, values);
            const free = r.windowFrom != null;
            if (free && tpl.draft.appButton) text += `\n\n${tpl.draft.appButton}: ${WA_APP_LINK}`;
            const base = {
                channel: "WHATSAPP",
                direction: "OUT",
                phone: r.phone,
                address: r.phone,
                kind: free ? "text" : "template",
                body: text,
                billKind: WA_BROADCAST_REF,
                billRefId: id,
                occurredAt: new Date(),
            };
            try {
                const externalId = free
                    ? await sendTextMessage(r.phone, text, r.windowFrom || null)
                    : await sendBillTemplate({ mobile10: r.phone, name: tpl.name, approved: tpl.draft, values, linkCode: "" });
                await prisma.message.create({ data: { ...base, businessNumberId: (free && r.windowFrom) || billsNumber, externalId, status: "sent" } });
            } catch (e) {
                const error = e instanceof Error ? e.message : String(e);
                await prisma.message.create({ data: { ...base, businessNumberId: billsNumber, status: "failed", error } }).catch(() => {});
            }
        };
        for (let i = 0; i < list.length; i += WA_BROADCAST_BATCH) {
            await Promise.all(list.slice(i, i + WA_BROADCAST_BATCH).map(one));
        }
    } catch (e) {
        console.error("[wa-broadcast] send failed", id, e);
    }
}

/** Per broadcast: messages sent, of which free, delivered, read, failed. */
export async function waBroadcastStats(ids: number[]): Promise<Record<number, WaBroadcastStats>> {
    if (!ids.length) return {};
    const rows = await prisma.message.groupBy({
        by: ["billRefId", "kind", "status"],
        where: { billKind: WA_BROADCAST_REF, billRefId: { in: ids }, direction: "OUT" },
        _count: { _all: true },
    });
    const out: Record<number, WaBroadcastStats> = {};
    for (const r of rows) {
        const s = (out[r.billRefId!] ??= { messaged: 0, free: 0, delivered: 0, read: 0, failed: 0 });
        const n = r._count._all;
        if (r.status === "failed") {
            s.failed += n;
            continue;
        }
        s.messaged += n;
        if (r.kind === "text") s.free += n;
        if (r.status === "delivered" || r.status === "read") s.delivered += n;
        if (r.status === "read") s.read += n;
    }
    return out;
}
