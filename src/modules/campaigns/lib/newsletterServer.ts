import "server-only";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { COMPANY_DETAILS } from "@/shared/lib/constants/companyDetails";
import { NEWSLETTER_DAILY_CAP, NEWSLETTER_GAP_MS } from "@/shared/lib/constants/campaigns";
import { formatRupees } from "@/shared/lib/format/moneyInr";
import { productPath } from "@/shared/lib/shop/productPublic";
import { loadStorefrontProductsCached } from "@/shared/lib/shop/storefrontProducts";
import { emailBodyToHtml, fillEmail, unsubscribeLine } from "@/shared/lib/email/emailTemplates";
import { sendMarketingEmail } from "@/shared/lib/email/marketingEmail";
import { isEmailConfigured } from "@/shared/lib/email/sendEmail";
import { unsubscribeUrl } from "@/shared/lib/email/unsubscribe";
import { EMPTY_RULES } from "@/modules/campaigns/lib/audience";
import { resolveAudience, resolveRules } from "@/modules/campaigns/lib/audienceServer";
import { NEWSLETTER_REF, type NewsletterCount, type NewsletterStats } from "./newsletter";

const SHOP = COMPANY_DETAILS.sites.shop;
/** A run holds a SENDING newsletter this long — a second run (Send now racing the job) leaves it alone. */
const LEASE_MS = 15 * 60_000;
/** "Not held" — what Send now and the schedule set, so the next run may take it at once. */
export const NEWSLETTER_FREE = new Date(0);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const todayStart = () => new Date(`${new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })}T00:00:00+05:30`);
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const fullUrl = (u: string) => (u.startsWith("/") ? `${SHOP}${u}` : u);

type Card = { name: string; price: string; mrp: string | null; link: string; imageUrl: string | null };

/** The chosen shop products, in the order picked; one the shop no longer shows is skipped. */
async function productCards(ids: number[]): Promise<Card[]> {
    if (!ids.length) return [];
    const byId = new Map((await loadStorefrontProductsCached()).map((p) => [p.id, p]));
    return ids.flatMap((id) => {
        const p = byId.get(id);
        if (!p) return [];
        return [
            {
                name: p.displayName,
                price: formatRupees(p.pricePaise / 100),
                mrp: p.mrpPaise && p.mrpPaise > p.pricePaise ? formatRupees(p.mrpPaise / 100) : null,
                link: `${SHOP}${productPath(p)}`,
                imageUrl: p.galleryUrls[0] ?? p.imageUrl,
            },
        ];
    });
}

type Letter = { title: string; body: string; url: string | null; productIds: number[] };

/** One customer's email: subject, plain text and HTML, the unsubscribe link at the foot. */
function compose(c: Letter, cards: Card[], name: string, unsubscribe: string) {
    const values = { customer: name.trim() || "Customer", shop: COMPANY_DETAILS.brandName };
    const body = fillEmail(c.body, values);
    const link = c.url ? fullUrl(c.url) : null;
    const text =
        body +
        (link ? `\n\n${link}` : "") +
        (cards.length ? `\n\n${cards.map((p) => `${p.name} — ${p.price}\n${p.link}`).join("\n\n")}` : "") +
        unsubscribeLine(unsubscribe);

    const button = link
        ? `<p style="margin:20px 0"><a href="${esc(link)}" style="background:#0f766e;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none;font-family:Arial,sans-serif;font-size:14px">Open</a></p>`
        : "";
    const productHtml = cards.length
        ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:16px;border-collapse:collapse;font-family:Arial,sans-serif">${cards
              .map(
                  (p) =>
                      `<tr><td style="padding:8px 12px 8px 0;vertical-align:top">${p.imageUrl ? `<a href="${esc(p.link)}"><img src="${esc(p.imageUrl)}" alt="" width="96" style="width:96px;height:auto;border:1px solid #eee;border-radius:6px"></a>` : ""}</td>` +
                      `<td style="padding:8px 0;vertical-align:top;font-size:14px"><a href="${esc(p.link)}" style="color:#111;font-weight:bold;text-decoration:none">${esc(p.name)}</a><br>` +
                      `<span style="color:#0f766e;font-weight:bold">${esc(p.price)}</span>${p.mrp ? ` <s style="color:#888">${esc(p.mrp)}</s>` : ""}<br>` +
                      `<a href="${esc(p.link)}" style="color:#0f766e">View in shop</a></td></tr>`,
              )
              .join("")}</table>`
        : "";
    const foot = `<p style="margin-top:28px;color:#888;font-size:12px;font-family:Arial,sans-serif">Don't want these emails? <a href="${esc(unsubscribe)}" style="color:#888">Unsubscribe</a></p>`;
    return {
        subject: fillEmail(c.title, values),
        text,
        html: emailBodyToHtml(body) + button + productHtml + foot,
        // One-click unsubscribe in Gmail / Yahoo — /portal/unsubscribe takes the POST.
        headers: { "List-Unsubscribe": `<${unsubscribe}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
    };
}

type Recipient = { name: string; email: string };

/**
 * Everyone a newsletter goes to: the audience (or every active customer with an
 * email), each person's primary verified email, one mail per address, less the
 * email unsubscribe list and — for one already going out — those who have it.
 */
async function recipients(audienceId: number | null, campaignId?: number) {
    const ids = audienceId ? await resolveAudience(audienceId).catch(() => [] as number[]) : await resolveRules({ ...EMPTY_RULES, reach: { ...EMPTY_RULES.reach, email: true } });
    const people = ids.length
        ? await prisma.person.findMany({
              where: { id: { in: ids } },
              select: { name: true, emails: { where: { verifiedAt: { not: null } }, select: { email: true }, orderBy: [{ isPrimary: "desc" }, { id: "asc" }], take: 1 } },
          })
        : [];
    const [optOuts, done] = await Promise.all([
        prisma.emailOptOut.findMany({ select: { email: true } }),
        campaignId
            ? prisma.message.findMany({ where: { billKind: NEWSLETTER_REF, billRefId: campaignId, direction: "OUT" }, select: { address: true } })
            : [],
    ]);
    const stopped = new Set(optOuts.map((o) => o.email));
    const had = new Set(done.map((m) => m.address));
    const list: Recipient[] = [];
    const seen = new Set<string>();
    let optedOut = 0;
    for (const p of people) {
        const email = p.emails[0]?.email.trim().toLowerCase();
        if (!email || seen.has(email)) continue;
        seen.add(email);
        if (stopped.has(email)) {
            optedOut++;
            continue;
        }
        if (!had.has(email)) list.push({ name: p.name, email });
    }
    return { list, customers: seen.size, optedOut };
}

export async function countNewsletter(audienceId: number | null): Promise<NewsletterCount> {
    const r = await recipients(audienceId);
    return { customers: r.customers, optedOut: r.optedOut, reach: r.list.length, dailyCap: NEWSLETTER_DAILY_CAP };
}

/** Send one copy to staff — nothing is logged, nobody else gets it. Throws the sender's error. */
export async function sendNewsletterTest(c: Letter, to: string, name: string): Promise<void> {
    const mail = compose(c, await productCards(c.productIds), name, unsubscribeUrl(to));
    await sendMarketingEmail({ to, ...mail, subject: `[Test] ${mail.subject}` });
}

/** Emails all newsletters may still send today. */
async function leftToday(): Promise<number> {
    const sent = await prisma.message.count({
        where: { channel: "EMAIL", billKind: NEWSLETTER_REF, direction: "OUT", status: "sent", occurredAt: { gte: todayStart() } },
    });
    return Math.max(0, NEWSLETTER_DAILY_CAP - sent);
}

/**
 * Send what today's cap allows of one SENDING newsletter; when nobody is left
 * it becomes SENT. Holds a 15-minute lease on the row, so two runs never mail
 * the same person. Returns how many went. Never throws.
 */
async function sendBatch(id: number): Promise<number> {
    // Not set up → wait; never burn the list on errors.
    if (!(await isEmailConfigured())) return 0;
    const now = new Date();
    const { count } = await prisma.campaign.updateMany({
        where: { id, channel: "EMAIL", status: "SENDING", updatedAt: { lt: new Date(now.getTime() - LEASE_MS) } },
        data: { updatedAt: now },
    });
    if (!count) return 0;
    let sent = 0;
    try {
        const c = await prisma.campaign.findUnique({ where: { id }, select: { title: true, body: true, url: true, productIds: true, audienceId: true } });
        if (!c) return 0;
        const { list } = await recipients(c.audienceId, id);
        if (!list.length) {
            await prisma.campaign.update({ where: { id }, data: { status: "SENT" } });
            return 0;
        }
        const cards = await productCards(c.productIds);
        const room = await leftToday();
        for (const r of list.slice(0, room)) {
            const mail = compose(c, cards, r.name, unsubscribeUrl(r.email));
            const base = { channel: "EMAIL", direction: "OUT", address: r.email, kind: "text", body: mail.subject, billKind: NEWSLETTER_REF, billRefId: id, occurredAt: new Date() };
            try {
                await sendMarketingEmail({ to: r.email, ...mail });
                await prisma.message.create({ data: { ...base, status: "sent" } });
                sent++;
            } catch (e) {
                const error = (e instanceof Error ? e.message : String(e)).slice(0, 500);
                await prisma.message.create({ data: { ...base, status: "failed", error } }).catch(() => {});
            }
            await sleep(NEWSLETTER_GAP_MS);
        }
        if (list.length <= room) await prisma.campaign.update({ where: { id }, data: { status: "SENT" } });
    } catch (e) {
        console.error("[newsletter] send failed", id, e);
    } finally {
        await prisma.campaign.updateMany({ where: { id, status: "SENDING" }, data: { updatedAt: NEWSLETTER_FREE } }).catch(() => {});
    }
    return sent;
}

/** Send now: the first batch, after the response. */
export const startNewsletter = (id: number) => sendBatch(id);

/**
 * The communications job: scheduled newsletters whose time has come start
 * sending, and every SENDING one gets today's share. Returns emails sent.
 */
export async function runNewsletters(now = new Date()): Promise<{ sent: number }> {
    await prisma.campaign.updateMany({
        where: { channel: "EMAIL", status: "SCHEDULED", scheduledAt: { lte: now } },
        data: { status: "SENDING", sentAt: now, updatedAt: NEWSLETTER_FREE },
    });
    const going = await prisma.campaign.findMany({ where: { channel: "EMAIL", status: "SENDING" }, select: { id: true }, orderBy: { sentAt: "asc" } });
    let sent = 0;
    for (const c of going) sent += await sendBatch(c.id);
    return { sent };
}

/** Per newsletter: emails sent, failed, and how many are still to go. */
export async function newsletterStats(rows: { id: number; status: string; audienceId: number | null }[]): Promise<Record<number, NewsletterStats>> {
    const ids = rows.filter((r) => r.status === "SENDING" || r.status === "SENT").map((r) => r.id);
    if (!ids.length) return {};
    const groups = await prisma.message.groupBy({
        by: ["billRefId", "status"],
        where: { billKind: NEWSLETTER_REF, billRefId: { in: ids }, direction: "OUT" },
        _count: { _all: true },
    });
    const out: Record<number, NewsletterStats> = {};
    for (const id of ids) out[id] = { sent: 0, failed: 0, left: 0 };
    for (const g of groups) {
        const s = out[g.billRefId!];
        if (g.status === "failed") s.failed += g._count._all;
        else s.sent += g._count._all;
    }
    for (const r of rows) if (r.status === "SENDING") out[r.id].left = (await recipients(r.audienceId, r.id)).list.length;
    return out;
}
