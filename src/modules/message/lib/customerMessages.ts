import "server-only";
import { optInMarketing, optOutMarketing, readStopReply } from "@/shared/lib/consent/marketingOptOut";
import { isTicketBillKind } from "@/modules/message/lib/messageLinks";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import type { Prisma } from "@/generated/prisma/client";
import { closingForAccounts } from "@/modules/accountancy/lib/aggregateLedger";
import { phoneMatchKey, phoneKeyVariants } from "@/shared/lib/format";
import { getHelpPipeline } from "@/modules/help/lib/helpPipeline";
import { getDealsPipeline } from "@/modules/deals/lib/dealsPipeline";
import { buildActorSnapshot } from "@/shared/lib/auth/actorSnapshot";
import { sourceCounterId } from "@/shared/lib/counter/sourceCounter";
import {
    conversationNumberId,
    downloadWaMedia,
    isBillSendConfigured,
    sendMediaMessage,
    sendTextMessage,
    sendTextWithAppButton,
    sendInteractiveMenu,
    type WaMenuOption,
    setWaUserBlocked,
    waMediaTypeFor,
} from "@/shared/lib/whatsapp/metaTemplates";
import { deleteR2, isR2Configured, messagesBucket, presignR2, putR2 } from "@/shared/lib/storage/r2";
import {
    WA_KEEP_INBOUND_MAX_BYTES,
    WA_MEDIA_LINK_SECONDS,
    WA_SEND_LIMIT_BYTES,
    WA_CONVERSATION_NEW_COMMANDS,
    WA_CONVERSATION_TIMEOUT_MS,
    WA_OFFER_REPLY_GAP_MS,
} from "@/shared/lib/constants/whatsapp";
import { publishChangeServer } from "@/shared/lib/realtime/serverPublish";
import { isAutoSend, getWaTemplateDraft } from "@/shared/lib/whatsapp/waTemplateStore";
import { fillBody } from "@/shared/lib/whatsapp/billTemplates";
import { getOrganisation } from "@/shared/lib/org/getOrganisation";
import { isWaRefused } from "@/shared/lib/whatsapp/waSendOutcome";
import { isSupplierAccount, notifyDealCreated, notifyHelpCreated } from "@/shared/lib/whatsapp/notifyBill";
import { otpWaNumber } from "@/shared/lib/whatsapp/waNumbers";
import { isOfferRequest } from "@/modules/coupons/lib/offerReply";
import { OFFER_REPLY_KIND, offerReply } from "@/modules/coupons/lib/offerReplyServer";
import { chatChannelLabel, isChatLogChannel } from "@/modules/message/lib/ticketChatRuns";

/**
 * Customer messages — the logic behind the Meta webhook and the Messages screen.
 *
 * A message is treated like a phone call (see prisma/schema/messages.prisma):
 * always a customer's, matched BY PHONE at read time; sometimes a ticket's;
 * sometimes a bill's. Everything here keys on the 10-digit `phone` match key.
 */

/** Meta allows free text only this long after the customer's last message. */
export const REPLY_WINDOW_MS = 24 * 60 * 60 * 1000;

export type CustomerOwner = {
    kind: "person" | "company";
    id: number;
    name: string;
    avatarUrl?: string | null;
    address?: string | null;
    accountId?: number | null;
    balance?: number | null;
    normalBalance?: "DEBIT" | "CREDIT" | null;
};

/**
 * Phone match keys → the customer each one belongs to. One index-backed IN
 * query over every stored format of the keys — the Call Log's own lookup.
 */
export async function ownersByPhone(keys: string[]): Promise<Map<string, CustomerOwner>> {
    const owners = new Map<string, CustomerOwner>();
    const unique = Array.from(new Set(keys.filter(Boolean)));
    if (!unique.length) return owners;
    const rows = await prisma.phone.findMany({
        where: { phone: { in: unique.flatMap(phoneKeyVariants) } },
        select: {
            phone: true,
            person: {
                select: {
                    id: true,
                    name: true,
                    avatarUrl: true,
                    address: true,
                    account: { select: { id: true, normalBalance: true } },
                },
            },
            company: {
                select: {
                    id: true,
                    name: true,
                    address: true,
                    account: { select: { id: true, normalBalance: true } },
                },
            },
        },
    });
    // Summed from the ledger (opening included) in one read for every match.
    const closing = await closingForAccounts(null, rows.flatMap((r) => {
        const id = r.person?.account?.id ?? r.company?.account?.id;
        return id != null ? [id] : [];
    }));
    for (const row of rows) {
        const key = phoneMatchKey(row.phone);
        if (!key || owners.has(key)) continue;
        if (row.person) {
            owners.set(key, {
                kind: "person",
                id: row.person.id,
                name: row.person.name,
                avatarUrl: row.person.avatarUrl,
                address: row.person.address,
                accountId: row.person.account?.id ?? null,
                balance: row.person.account ? closing.get(row.person.account.id) ?? 0 : null,
                normalBalance: (row.person.account?.normalBalance as "DEBIT" | "CREDIT") ?? null,
            });
        } else if (row.company) {
            owners.set(key, {
                kind: "company",
                id: row.company.id,
                name: row.company.name,
                avatarUrl: null,
                address: row.company.address,
                accountId: row.company.account?.id ?? null,
                balance: row.company.account ? closing.get(row.company.account.id) ?? 0 : null,
                normalBalance: (row.company.account?.normalBalance as "DEBIT" | "CREDIT") ?? null,
            });
        }
    }
    return owners;
}

/** "person:12" / "company:7" — the key one customer's numbers merge under on the Messages screen. */
export function ownerKey(o: Pick<CustomerOwner, "kind" | "id">): string {
    return `${o.kind}:${o.id}`;
}

/**
 * Every match key the customer owning `phone` has, `phone` first. A number that
 * is not a party yet answers just itself. The Messages screen shows these as
 * one chat; storage stays per number (the merge is display-only for now).
 */
export async function partyPhones(phone: string, owner?: CustomerOwner | null): Promise<string[]> {
    const o = owner === undefined ? (await ownersByPhone([phone])).get(phone) ?? null : owner;
    if (!o) return [phone];
    const rows = await prisma.phone.findMany({
        where: o.kind === "person" ? { personId: o.id } : { companyId: o.id },
        select: { phone: true },
    });
    const keys = rows.map((r) => phoneMatchKey(r.phone)).filter((k): k is string => !!k);
    return Array.from(new Set([phone, ...keys]));
}

// ── Conversations (MessageConversation) ─────────────────────────────────────────
//
// A conversation is a run of messages with one number about ONE thing. Its topic
// decides which ticket a message joins — never a guess from older messages.
// See prisma/schema/messages.prisma for the full rule.

export type ConversationTopic = "ASKING" | "TICKET" | "NEW";
type ConversationRow = { id: number; topic: string; ticketId: number | null; menuTicketIds: number[]; lastMessageAt: Date };
const CONVERSATION_SELECT = { id: true, topic: true, ticketId: true, menuTicketIds: true, lastMessageAt: true } as const;

/** True when the customer's whole message is one of the "start over" commands. */
export function isNewConversationCommand(text: string): boolean {
    const t = text.trim().toLowerCase();
    return (WA_CONVERSATION_NEW_COMMANDS as readonly string[]).includes(t);
}

/**
 * The number's open conversation, or null. One that has gone quiet past the
 * timeout is closed here (lazily — no cron) unless `ignoreTimeout`: a staff
 * reply continues the last conversation however old it is.
 */
export async function currentConversation(phone: string, opts: { ignoreTimeout?: boolean; at?: Date } = {}): Promise<ConversationRow | null> {
    const conv = await prisma.messageConversation.findFirst({
        where: { phone, closedAt: null },
        orderBy: { startedAt: "desc" },
        select: CONVERSATION_SELECT,
    });
    if (!conv || opts.ignoreTimeout) return conv;
    const now = opts.at ?? new Date();
    if (now.getTime() - conv.lastMessageAt.getTime() <= WA_CONVERSATION_TIMEOUT_MS) return conv;
    await prisma.messageConversation.update({
        where: { id: conv.id },
        data: { closedAt: new Date(conv.lastMessageAt.getTime() + WA_CONVERSATION_TIMEOUT_MS), closedReason: "TIMEOUT" },
    });
    return null;
}

export function openConversation(phone: string, topic: ConversationTopic, at: Date, menuTicketIds: number[] = []) {
    return prisma.messageConversation.create({
        data: { phone, topic, menuTicketIds, startedAt: at, lastMessageAt: at },
        select: CONVERSATION_SELECT,
    });
}

/** End the number's open conversation (staff Close, or the customer's /new). */
export async function closeConversation(phone: string, reason: "STAFF" | "CUSTOMER", userId?: number): Promise<boolean> {
    const { count } = await prisma.messageConversation.updateMany({
        where: { phone, closedAt: null },
        data: { closedAt: new Date(), closedReason: reason, closedByUserId: userId ?? null },
    });
    let done = count > 0;
    // Nothing open (timed out, after-template, or never started) — staff's Close
    // still means "no reply needed": record an empty STAFF-closed conversation.
    // That row is what takes the chat off the popup, and it also ends a pending
    // "Send menu" (the latest conversation is no longer AFTER_TEMPLATE).
    if (!done && reason === "STAFF") {
        // Already closed by staff / the customer since their last message — a
        // second press has nothing new to record.
        const [lastIn, lastClose] = await Promise.all([
            prisma.message.findFirst({ where: { phone, direction: "IN" }, orderBy: { occurredAt: "desc" }, select: { occurredAt: true } }),
            prisma.messageConversation.findFirst({
                where: { phone, closedReason: { in: ["STAFF", "CUSTOMER"] } },
                orderBy: { closedAt: "desc" },
                select: { closedAt: true },
            }),
        ]);
        if (lastClose?.closedAt && (!lastIn || lastClose.closedAt >= lastIn.occurredAt)) {
            void publishChangeServer(["messages"]);
            return true;
        }
        const at = new Date();
        await prisma.messageConversation.create({
            data: { phone, startedAt: at, lastMessageAt: at, closedAt: at, closedReason: "STAFF", closedByUserId: userId ?? null },
        });
        done = true;
    }
    if (done) void publishChangeServer(["messages"]);
    return done;
}

/** The conversation a staff-side row (reply, note) belongs to: the open one,
 *  else a fresh NEW one — staff writing first starts a conversation. */
export async function conversationForStaff(phone: string, at: Date): Promise<ConversationRow> {
    return (await currentConversation(phone, { ignoreTimeout: true })) ?? openConversation(phone, "NEW", at);
}

export async function touchConversation(id: number, at: Date) {
    await prisma.messageConversation.updateMany({ where: { id, lastMessageAt: { lt: at } }, data: { lastMessageAt: at } });
}

/**
 * Put a conversation on a ticket: the topic becomes TICKET and every message in
 * it that is not on a ticket yet moves there and is written into the ticket's
 * history — in order, with one query for the staff names.
 */
export async function attachConversationToTicket(conversationId: number, ticketId: number, owner: CustomerOwner | null): Promise<void> {
    await prisma.messageConversation.update({ where: { id: conversationId }, data: { topic: "TICKET", ticketId } });
    const loose = await prisma.message.findMany({
        where: { conversationId, ticketId: null, direction: { in: ["IN", "OUT"] } },
        orderBy: { occurredAt: "asc" },
        select: { id: true, channel: true, direction: true, body: true, senderName: true, sentByUserId: true, occurredAt: true },
    });
    if (!loose.length) return;
    const staffIds = Array.from(new Set(loose.map((m) => m.sentByUserId).filter((v): v is number => v != null)));
    const staff = staffIds.length ? await prisma.user.findMany({ where: { id: { in: staffIds } }, select: { id: true, name: true } }) : [];
    const staffName = new Map(staff.map((u) => [u.id, u.name]));
    // One write for the whole history: all lines go in, or none do.
    const rows = loose.filter((m) => m.body).map((m) => {
        const isOut = m.direction === "OUT";
        return ticketLogRow({
            ticketId,
            authorName: isOut
                ? (m.sentByUserId != null ? staffName.get(m.sentByUserId) ?? "Staff" : "System")
                : (m.senderName ?? owner?.name ?? "Customer"),
            text: m.body,
            direction: isOut ? "OUT" : "IN",
            occurredAt: m.occurredAt,
            userId: m.sentByUserId ?? undefined,
            messageId: m.id,
            channel: m.channel,
        });
    });
    try {
        if (rows.length) await prisma.ticketLog.createMany({ data: rows });
    } catch (e) {
        console.error("[messages] could not copy the chat into ticket", ticketId, e);
    }
    await prisma.message.updateMany({ where: { id: { in: loose.map((m) => m.id) } }, data: { ticketId } });
}

export type ConversationView = { id: number; topic: ConversationTopic; ticketId: number | null; startedAt: string };

/** The open (not timed-out) conversation of each number — one query. */
export async function conversationsByPhone(phones: string[]): Promise<Map<string, ConversationView>> {
    const out = new Map<string, ConversationView>();
    const unique = Array.from(new Set(phones.filter(Boolean)));
    if (!unique.length) return out;
    const rows = await prisma.messageConversation.findMany({
        where: { phone: { in: unique }, closedAt: null, lastMessageAt: { gte: new Date(Date.now() - WA_CONVERSATION_TIMEOUT_MS) } },
        orderBy: { startedAt: "asc" },
        select: { id: true, phone: true, topic: true, ticketId: true, startedAt: true },
    });
    for (const r of rows) out.set(r.phone, { id: r.id, topic: r.topic as ConversationTopic, ticketId: r.ticketId, startedAt: r.startedAt.toISOString() });
    return out;
}

export type ActiveTicketSummary = {
    id: number;
    title: string;
    /** Short topic keyword(s) for compact tap buttons and typed-name matching. */
    shortTitle?: string;
    pipelineName: string;
    statusLabel: string;
    kind: "repair" | "deal" | "help" | "order" | "ticket";
};

function formatTicketShortDate(d: Date): string {
    return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
}

/**
 * Find active (unclosed) tickets and deals for a customer across repair, deal, help, and orders.
 * Returns up to 3 most recently updated items.
 */
export async function findCustomerActiveTickets(
    phone: string,
    owner: CustomerOwner | null
): Promise<ActiveTicketSummary[]> {
    const orConditions: Record<string, unknown>[] = [
        { deal: { phone: { endsWith: phone } } },
        { help: { phone: { endsWith: phone } } },
        { order: { guestPhone: { endsWith: phone } } },
    ];
    if (owner?.accountId) {
        orConditions.push({ accountId: owner.accountId });
        orConditions.push({ repair: { device: { accountId: owner.accountId } } });
    }
    if (owner?.kind === "person") {
        orConditions.push({ deal: { personId: owner.id } });
        orConditions.push({ help: { personId: owner.id } });
        orConditions.push({ order: { personId: owner.id } });
    } else if (owner?.kind === "company") {
        orConditions.push({ deal: { companyId: owner.id } });
        orConditions.push({ help: { companyId: owner.id } });
    }

    const tickets = await prisma.ticket.findMany({
        where: {
            closedAt: null,
            OR: orConditions,
        },
        orderBy: { updatedAt: "desc" },
        take: 3,
        select: {
            id: true,
            title: true,
            createdAt: true,
            pipeline: { select: { name: true } },
            ticketStatus: { select: { label: true } },
            repair: {
                select: {
                    ticketNo: true,
                    device: { select: { type: true, brand: true, model: true } },
                },
            },
            deal: { select: { contactName: true } },
            help: { select: { subject: true } },
            order: { select: { legacyStatus: true } },
        },
    });

    return tickets.map((t) => {
        const dateStr = formatTicketShortDate(t.createdAt);
        let kind: ActiveTicketSummary["kind"] = "ticket";
        let shortTitle = t.title?.trim() || undefined;
        let displayTitle = shortTitle ? `enquiry (${dateStr}) related to ${shortTitle}` : `enquiry (${dateStr})`;
        if (t.repair) {
            kind = "repair";
            const dev = t.repair.device;
            const devDesc = [dev?.brand, dev?.model].filter(Boolean).join(" ");
            shortTitle = devDesc ? `${devDesc} repair` : (t.title?.trim() || "device repair");
            displayTitle = `${shortTitle} (${dateStr})`;
        } else if (t.deal) {
            kind = "deal";
            shortTitle = t.title?.trim() || undefined;
            displayTitle = shortTitle ? `enquiry (${dateStr}) related to ${shortTitle}` : `enquiry (${dateStr})`;
        } else if (t.help) {
            kind = "help";
            shortTitle = (t.help.subject ?? t.title)?.trim() || undefined;
            displayTitle = shortTitle ? `enquiry (${dateStr}) related to ${shortTitle}` : `enquiry (${dateStr})`;
        } else if (t.order) {
            kind = "order";
            shortTitle = t.title?.trim() || undefined;
            displayTitle = shortTitle ? `order (${dateStr}) — ${shortTitle}` : `order (${dateStr})`;
        }

        return {
            id: t.id,
            title: displayTitle,
            shortTitle,
            pipelineName: t.pipeline?.name || "Support",
            statusLabel: t.ticketStatus?.label || "Active",
            kind,
        };
    });
}

const NUM_EMOJIS = ["1️⃣", "2️⃣", "3️⃣", "4️⃣"];

const SOMETHING_ELSE = "Something else";
const YES_ABOUT_THAT = "Yes, about that";

/** The ticket menu: a greeting + question, and its options. Each option's id
 *  is "menu:<n>" — the n a typed reply would use, so taps and typing agree. */
export function buildTicketMenu(
    customerName: string | null,
    tickets: ActiveTicketSummary[],
    customGreetingHeader?: string
): { body: string; options: WaMenuOption[] } {
    // Friendly, like a shopkeeper who remembers — no ids, statuses or
    // "ticket/deal" words; a formal menu reads as a sales pitch or a scam.
    const defaultGreeting = customerName
        ? `Hi ${customerName} 👋 Good to hear from you again!`
        : `Hi 👋 Good to hear from you again!`;
    const custom = customGreetingHeader?.trim();
    // Saved copies of the old formal wording fall back to the friendly one.
    const greeting = custom && !/active job/i.test(custom) ? custom : defaultGreeting;

    if (tickets.length === 1) {
        return {
            body: `${greeting}\n\nIs this about your *${tickets[0].title}*, or something else?`,
            options: [
                { id: "menu:1", title: YES_ABOUT_THAT, description: tickets[0].title },
                { id: "menu:2", title: SOMETHING_ELSE },
            ],
        };
    }
    const lines = [
        ...tickets.map((t, i) => `${NUM_EMOJIS[i] ?? `${i + 1}.`} your ${t.title}`),
        `${NUM_EMOJIS[tickets.length] ?? `${tickets.length + 1}.`} ${SOMETHING_ELSE}`,
    ];
    return {
        body: `${greeting}\n\nIs this about one of these?\n\n${lines.join("\n")}`,
        options: [
            ...tickets.map((t, i) => ({
                id: `menu:${i + 1}`,
                title: t.shortTitle ? `${i + 1}. ${t.shortTitle}` : `Option ${i + 1}`,
                description: `your ${t.title}`,
            })),
            { id: `menu:${tickets.length + 1}`, title: SOMETHING_ELSE },
        ],
    };
}

/** The same menu as typed text — the fallback when a tap menu cannot be sent. */
export function buildTicketAutoReplyMenu(
    customerName: string | null,
    tickets: ActiveTicketSummary[],
    customGreetingHeader?: string
): string {
    const { body, options } = buildTicketMenu(customerName, tickets, customGreetingHeader);
    if (tickets.length > 1) return body;
    const lines = options.map((o, i) => `${NUM_EMOJIS[i] ?? `${i + 1}.`} ${o.title}`);
    return `${body}\n\n${lines.join("\n")}`;
}

const normWords = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
const YES_WORDS = new Set(["yes", "ya", "yaa", "yeah", "yep", "y", "ha", "haa", "haan", "han", "ji", "haan ji", "ok", "okay", "yes about that", "yes sir", "yes please"]);
const NEW_WORDS = new Set(["no", "nahi", "nahin", "nope", "n", "something else", "else", "other", "another", "new", "different"]);

/** Which menu option a reply picks: a ticket id, "NEW", or null (not a pick).
 *  A tapped option ("menu:2"), a typed number ("2", "2.", "2) my screen"),
 *  "yes" / "haan" when only one job was offered, "no" / "something else",
 *  or the exact job name. "yes" with several jobs is not a guess — null. */
function parseMenuChoice(text: string, menuTicketIds: number[], titles: Map<number, string> = new Map()): number | "NEW" | null {
    const byNumber = (n: number) =>
        n >= 1 && n <= menuTicketIds.length ? menuTicketIds[n - 1] : n === menuTicketIds.length + 1 ? "NEW" : null;
    const tap = text.match(/^menu:(\d{1,2})$/);
    if (tap) return byNumber(parseInt(tap[1], 10));
    const m = text.trim().match(/^(\d{1,2})(?:[.\-)]|\s|$)/);
    if (m) return byNumber(parseInt(m[1], 10));
    const w = normWords(text);
    if (!w) return null;
    if (YES_WORDS.has(w)) return menuTicketIds.length === 1 ? menuTicketIds[0] : null;
    if (NEW_WORDS.has(w)) return "NEW";
    for (const id of menuTicketIds) {
        const t = titles.get(id);
        if (t && normWords(t) === w) return id;
    }
    return null;
}

/** Send an automatic text in a conversation and store it on the thread. Never throws. */
async function sendAutoText(args: {
    phone: string;
    text: string;
    conversationId: number;
    ticketId: number | null;
    businessNumberId: string | null;
    /** Send as a tap menu (text is then the typed fallback / stored copy). */
    menu?: { body: string; options: WaMenuOption[] };
    /** Marks what the text was (Message.billKind), so a repeat can be held back. */
    billKind?: string;
    /** A picture on top and an "Open in app" button under the text; plainText says it all in words. */
    photo?: { link: string; plainText: string } | null;
}): Promise<void> {
    if (!(await isBillSendConfigured()) || !args.text) return;
    const fromNumberId = args.businessNumberId || (await conversationNumberId()) || null;
    try {
        let extId: string | null = null;
        if (args.menu && args.menu.options.length <= 10) {
            try {
                extId = await sendInteractiveMenu(args.phone, args.menu.body, args.menu.options, fromNumberId);
            } catch (e) {
                // Unclear: the customer may have the menu — no second one.
                if (!isWaRefused(e)) throw e;
                console.error("[messages] tap menu refused, sending typed menu", e);
            }
        }
        if (!extId) {
            extId = args.photo
                ? await sendTextWithAppButton(args.phone, args.text, fromNumberId, args.photo)
                : await sendTextMessage(args.phone, args.text, fromNumberId);
        }
        const at = new Date();
        await prisma.message.create({
            data: {
                channel: "WHATSAPP",
                direction: "OUT",
                phone: args.phone,
                address: args.phone,
                businessNumberId: fromNumberId,
                kind: "text",
                body: args.photo?.plainText ?? args.text,
                externalId: extId,
                billKind: args.billKind ?? null,
                ticketId: args.ticketId,
                conversationId: args.conversationId,
                status: "sent",
                occurredAt: at,
            },
        });
        await touchConversation(args.conversationId, at);
    } catch (e) {
        console.error("[messages] could not send automatic reply", e);
    }
}

/** The selection menu, sent once when a conversation opens with active jobs. */
async function sendTicketMenu(args: {
    phone: string;
    conversationId: number;
    customerName: string | null;
    active: ActiveTicketSummary[];
    businessNumberId: string | null;
}): Promise<void> {
    const draft = await getWaTemplateDraft("TICKET_AUTO_REPLY");
    const greetingHeader = fillBody(draft.body, {
        customer: args.customerName ?? "there",
        shop: getOrganisation().brandName,
    });
    await sendAutoText({
        phone: args.phone,
        text: buildTicketAutoReplyMenu(args.customerName, args.active, greetingHeader),
        menu: buildTicketMenu(args.customerName, args.active, greetingHeader),
        conversationId: args.conversationId,
        ticketId: null,
        businessNumberId: args.businessNumberId,
    });
}

/** Does this message get the running coupons back? It asks for an offer, the
 *  switch is on, and the customer has not had the list in the last 24 hours. */
async function wantsOffers(phone: string, offerText: string | null, at: Date): Promise<boolean> {
    if (!offerText || !isOfferRequest(offerText)) return false;
    if (!(await isBillSendConfigured()) || !(await isAutoSend(OFFER_REPLY_KIND))) return false;
    const sent = await prisma.message.findFirst({
        where: { phone, direction: "OUT", billKind: OFFER_REPLY_KIND, occurredAt: { gt: new Date(at.getTime() - WA_OFFER_REPLY_GAP_MS) } },
        select: { id: true },
    });
    return !sent;
}

/** Send the customer every coupon they can use. Never throws. */
async function sendOfferReply(args: {
    phone: string;
    conversationId: number;
    ticketId: number | null;
    businessNumberId: string | null;
    customerName: string | null;
    accountId: number | null;
}): Promise<void> {
    try {
        const { text, photo } = await offerReply({ customerName: args.customerName, accountId: args.accountId });
        await sendAutoText({ ...args, text, billKind: OFFER_REPLY_KIND, photo });
    } catch (e) {
        console.error("[messages] could not send the offer reply", e);
    }
}

const ACK_NEW_WITH_TEXT = "Got it 👍 We'll reply here shortly.";
const ACK_NEW_EMPTY = "Sure 👍 Tell us what you need and we'll help.";

function ackForTicket(t: ActiveTicketSummary | null, withText: boolean): string {
    const about = t ? `your *${t.title}*` : "that";
    return withText
        ? `Got it 👍 About ${about} — we'll reply here shortly.`
        : `Sure 👍 What would you like to know about ${about}?`;
}

/** True when our latest message to this number is a template (bill, receipt …)
 *  sent within the conversation timeout and the customer has not written since —
 *  i.e. this incoming message is the first one after it. */
async function firstReplyAfterTemplate(phone: string, at: Date): Promise<boolean> {
    const last = await prisma.message.findFirst({
        where: { phone, direction: { in: ["IN", "OUT"] }, occurredAt: { lte: at } },
        orderBy: { occurredAt: "desc" },
        select: { direction: true, kind: true, occurredAt: true },
    });
    return !!last && last.direction === "OUT" && last.kind === "template"
        && at.getTime() - last.occurredAt.getTime() <= WA_CONVERSATION_TIMEOUT_MS;
}

/**
 * Staff's "Send menu": the number's latest conversation was a quiet
 * AFTER_TEMPLATE one, staff judged the message real — open an ASKING
 * conversation and send the ticket menu. False when not applicable.
 */
export async function sendMenuAfterTemplate(phone: string): Promise<boolean> {
    if (!(await menuAfterTemplateApplies(phone))) return false;
    const owner = (await ownersByPhone([phone])).get(phone) ?? null;
    const active = await findCustomerActiveTickets(phone, owner);
    const last = await prisma.message.findFirst({
        where: { phone, direction: "IN" },
        orderBy: { occurredAt: "desc" },
        select: { senderName: true, businessNumberId: true },
    });
    const opened = await openConversation(phone, "ASKING", new Date(), active.map((t) => t.id));
    await sendTicketMenu({ phone, conversationId: opened.id, customerName: owner?.name ?? last?.senderName ?? null, active, businessNumberId: last?.businessNumberId ?? null });
    void publishChangeServer(["messages"]);
    return true;
}

/** Whether "Send menu" applies: no open conversation, the latest one closed as
 *  AFTER_TEMPLATE, the customer has active jobs and the menu is switched on. */
export async function menuAfterTemplateApplies(phone: string): Promise<boolean> {
    if (await currentConversation(phone, { ignoreTimeout: true })) return false;
    const latest = await prisma.messageConversation.findFirst({
        where: { phone },
        orderBy: { startedAt: "desc" },
        select: { closedReason: true },
    });
    if (latest?.closedReason !== "AFTER_TEMPLATE") return false;
    if (!(await isBillSendConfigured()) || !(await isAutoSend("TICKET_AUTO_REPLY"))) return false;
    const owner = (await ownersByPhone([phone])).get(phone) ?? null;
    return (await findCustomerActiveTickets(phone, owner)).length > 0;
}

/**
 * Decide the conversation an incoming message belongs to, and what (if
 * anything) to send back once it is stored:
 *   - /new (or another command) ends the current conversation;
 *   - no open conversation -> open one: ASKING + the menu when the customer has
 *     active jobs, otherwise NEW;
 *   - ASKING and the message is a menu pick -> TICKET (the whole conversation
 *     moves onto that ticket) or NEW, with an acknowledgement;
 *   - a message asking for an offer gets the customer's coupons, and only that
 *     (no menu, no acknowledgement);
 *   - anything else just follows the conversation's topic — never re-asked.
 */
async function routeInbound(args: {
    phone: string;
    text: string;
    /** The id of a tapped menu option ("menu:2"), when the message is a tap. */
    menuPick?: string | null;
    /** What the customer typed (text or photo caption) — null for a tap or a file name. */
    offerText: string | null;
    at: Date;
    owner: CustomerOwner | null;
    senderName: string | null;
    businessNumberId: string | null;
}): Promise<{ conv: ConversationRow; afterStore: (() => Promise<void>) | null; bareMenuPick?: boolean }> {
    const { phone, text, at, owner } = args;
    const command = isNewConversationCommand(text);
    if (command) await closeConversation(phone, "CUSTOMER");

    let conv = await currentConversation(phone, { at });
    if (!conv && !command && (await firstReplyAfterTemplate(phone, at))) {
        // Likely the customer's own WhatsApp Business greeting / away message
        // answering our bill — no menu (saves a send). Born closed, so their
        // next message opens a normal conversation. The popup still raises it.
        const quiet = await openConversation(phone, "NEW", at);
        await prisma.messageConversation.update({ where: { id: quiet.id }, data: { closedAt: at, closedReason: "AFTER_TEMPLATE" } });
        return { conv: quiet, afterStore: null };
    }
    const offers = !command && (await wantsOffers(phone, args.offerText, at));
    const replyOffers = (c: ConversationRow) => () => sendOfferReply({
        phone, conversationId: c.id, ticketId: c.topic === "TICKET" ? c.ticketId : null, businessNumberId: args.businessNumberId,
        customerName: owner?.name ?? args.senderName, accountId: owner?.accountId ?? null,
    });
    if (!conv && offers) {
        const opened = await openConversation(phone, "NEW", at);
        return { conv: opened, afterStore: replyOffers(opened) };
    }
    if (!conv) {
        const active = await findCustomerActiveTickets(phone, owner);
        const menuOn = active.length > 0 && (await isBillSendConfigured()) && (await isAutoSend("TICKET_AUTO_REPLY"));
        const opened = await openConversation(phone, menuOn ? "ASKING" : "NEW", at, menuOn ? active.map((t) => t.id) : []);
        const base = { phone, conversationId: opened.id, businessNumberId: args.businessNumberId };
        const afterStore = menuOn
            ? () => sendTicketMenu({ ...base, customerName: owner?.name ?? args.senderName, active })
            : command
                ? () => sendAutoText({ ...base, text: ACK_NEW_EMPTY, ticketId: null })
                : null;
        return { conv: opened, afterStore };
    }

    if (conv.topic === "ASKING") {
        let active: ActiveTicketSummary[] | null = null;
        let pick = parseMenuChoice(args.menuPick || text, conv.menuTicketIds);
        if (pick == null && !args.menuPick && !/^\d/.test(text.trim()) && normWords(text)) {
            // Maybe they typed the job's name — only then look the titles up.
            active = await findCustomerActiveTickets(phone, owner);
            pick = parseMenuChoice(text, conv.menuTicketIds, new Map(active.map((t) => [t.id, t.shortTitle ?? t.title])));
        }
        if (pick == null) return { conv, afterStore: offers ? replyOffers(conv) : null };
        // A tap, a bare number or a yes/no word is only a pick; "2 my screen
        // is broken" also carries a question for staff.
        const typed = text.trim().replace(/^\d{1,2}[.\-)]?\s*/, "");
        const withText = !args.menuPick && /^\d/.test(text.trim()) && typed.length > 0;
        const base = { phone, conversationId: conv.id, businessNumberId: args.businessNumberId };
        if (pick === "NEW") {
            await prisma.messageConversation.update({ where: { id: conv.id }, data: { topic: "NEW" } });
            conv = { ...conv, topic: "NEW" };
            if (offers) return { conv, afterStore: replyOffers(conv) };
            return { conv, bareMenuPick: !withText, afterStore: () => sendAutoText({ ...base, text: withText ? ACK_NEW_WITH_TEXT : ACK_NEW_EMPTY, ticketId: null }) };
        }
        await attachConversationToTicket(conv.id, pick, owner);
        conv = { ...conv, topic: "TICKET", ticketId: pick };
        const t = (active ?? (await findCustomerActiveTickets(phone, owner))).find((x) => x.id === pick) ?? null;
        return { conv, bareMenuPick: !withText, afterStore: () => sendAutoText({ ...base, text: ackForTicket(t, withText), ticketId: pick }) };
    }
    return { conv, afterStore: offers ? replyOffers(conv) : null };
}

/**
 * Record a message directly into the ticket's activity timeline (TicketLog).
 * Keeps ticket history authoritative and informative across repairs, deals, and helpdesk.
 */
type TicketLine = {
    ticketId: number;
    authorName: string;
    text: string;
    direction: "IN" | "OUT";
    occurredAt?: Date;
    userId?: number;
    /** The Message row — lets the ticket timeline show its photo / file. */
    messageId?: number;
    /** WHATSAPP (default) | APP — the in-app chat writes "💬 App (…)". */
    channel?: string;
};

/** One chat line (WhatsApp or in-app) for a ticket's timeline, ready to save. */
function ticketLogRow(args: TicketLine): Prisma.TicketLogCreateManyInput {
    const channel = args.channel === "APP" ? "APP" : "WHATSAPP";
    const label = chatChannelLabel(channel);
    const prefix = args.direction === "OUT" ? `💬 ${label} (Staff - ${args.authorName}): ` : `💬 ${label} (${args.authorName}): `;
    return {
        ticketId: args.ticketId,
        kind: "NOTE",
        visibility: "PUBLIC",
        note: `${prefix}${args.text}`,
        author: { userName: args.authorName, userId: args.userId, channel },
        ...(args.messageId ? { data: { messageId: args.messageId } } : {}),
        createdAt: args.occurredAt ?? new Date(),
    };
}

export async function logMessageToTicket(args: TicketLine): Promise<void> {
    if (!args.ticketId || !args.text) return;
    try {
        await prisma.ticketLog.create({ data: ticketLogRow(args) });
    } catch (e) {
        // Non-blocking log creation
        console.error("[messages] could not log message to ticket", e);
    }
}


// ── Meta webhook payload (only the parts we read) ───────────────────────────────
type WaInbound = {
    id: string;
    from: string;
    timestamp?: string;
    type?: string;
    context?: { id?: string };
    text?: { body?: string };
    button?: { text?: string };
    interactive?: { button_reply?: { id?: string; title?: string }; list_reply?: { id?: string; title?: string } };
    image?: { id?: string; caption?: string };
    video?: { id?: string; caption?: string };
    audio?: { id?: string; voice?: boolean };
    sticker?: { id?: string };
    document?: { id?: string; caption?: string; filename?: string };
    location?: { name?: string; address?: string };
    /** Only on type "unsupported": Meta's reason it would not pass the content on. */
    errors?: { code?: number; title?: string; message?: string; error_data?: { details?: string } }[];
};

/** "[unsupported] <Meta's reason> (<code>)" — the reason is all Meta gives us;
 *  the content itself can never be fetched again. */
function unsupportedBody(m: WaInbound): string {
    const e = m.errors?.[0];
    const why = (e?.error_data?.details || e?.title || e?.message || "").trim();
    return why ? `[unsupported] ${why}${e?.code ? ` (${e.code})` : ""}` : "[unsupported]";
}
type WaStatus = {
    id: string;
    status?: string;
    timestamp?: string;
    errors?: { title?: string; message?: string }[];
};
export type WaChangeValue = {
    /** Which of our numbers the change is for. */
    metadata?: { phone_number_id?: string; display_phone_number?: string };
    contacts?: { wa_id?: string; profile?: { name?: string } }[];
    messages?: WaInbound[];
    statuses?: WaStatus[];
    /** `smb_message_echoes` (coexistence): what staff typed in the WhatsApp
     *  Business app on the phone. `from` = our number, `to` = the customer. */
    message_echoes?: (WaInbound & { to?: string })[];
};

function metaTime(ts: string | undefined): Date {
    const n = Number(ts);
    return Number.isFinite(n) && n > 0 ? new Date(n * 1000) : new Date();
}

/** What a message says, as one line of text (the list preview). A file's own
 *  content is kept separately — see keepInboundMedia. */
function inboundBody(m: WaInbound): string {
    switch (m.type) {
        case "text": return m.text?.body ?? "";
        case "button": return m.button?.text ?? "";
        case "interactive": return m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? "";
        case "image": return m.image?.caption ? `[image] ${m.image.caption}` : "[image]";
        case "video": return m.video?.caption ? `[video] ${m.video.caption}` : "[video]";
        case "document": return `[document] ${m.document?.caption ?? m.document?.filename ?? ""}`.trim();
        case "location": return `[location] ${[m.location?.name, m.location?.address].filter(Boolean).join(", ")}`.trim();
        case "unsupported":
            // Log the whole payload once, to learn which kinds turn up.
            console.warn("[messages] unsupported from Meta", JSON.stringify(m).slice(0, 2000));
            return unsupportedBody(m);
        default: return `[${m.type ?? "message"}]`;
    }
}

type MediaFields = { mediaKey: string | null; mediaType: string | null; fileName: string | null; mediaSize: number | null };
const NO_MEDIA: MediaFields = { mediaKey: null, mediaType: null, fileName: null, mediaSize: null };

/**
 * Copy a customer's attachment from Meta into our private R2 bucket. Meta's
 * own download link expires, so this is done once, as the message arrives.
 * Never throws: a failed copy still stores the message, just without the file.
 */
async function keepInboundMedia(m: WaInbound, numberId: string | null): Promise<MediaFields> {
    const mediaId = m.image?.id ?? m.video?.id ?? m.audio?.id ?? m.sticker?.id ?? m.document?.id;
    if (!mediaId || !isR2Configured()) return NO_MEDIA;
    try {
        const file = await downloadWaMedia(mediaId, numberId);
        if (file.size > WA_KEEP_INBOUND_MAX_BYTES) return { ...NO_MEDIA, mediaType: file.mime, mediaSize: file.size };
        const key = `in/${new Date().toISOString().slice(0, 7)}/${m.id.replace(/[^A-Za-z0-9_-]/g, "")}${extFor(file.mime, m.document?.filename)}`;
        await putR2(messagesBucket(), key, file.bytes, file.mime);
        return { mediaKey: key, mediaType: file.mime, fileName: m.document?.filename ?? null, mediaSize: file.size };
    } catch (e) {
        console.error("[messages] could not keep attachment", m.id, e);
        return NO_MEDIA;
    }
}

const EXT: Record<string, string> = {
    "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "video/mp4": ".mp4", "video/3gpp": ".3gp",
    "audio/ogg": ".ogg", "audio/mpeg": ".mp3", "audio/mp4": ".m4a", "audio/aac": ".aac", "audio/amr": ".amr",
    "application/pdf": ".pdf",
};
function extFor(mime: string, fileName?: string | null): string {
    const fromName = fileName?.match(/\.[A-Za-z0-9]{1,8}$/)?.[0];
    return (fromName ?? EXT[mime] ?? "").toLowerCase();
}

/**
 * A short-lived link to show / download an attachment. Null when R2 is off.
 * Signed as of the start of the current window and valid for two windows, so
 * every thread reload in that window gets the SAME URL — the browser serves the
 * photo from its cache instead of downloading it again — and a link handed out
 * late in a window still has at least one full window left.
 */
export function mediaLink(key: string | null, fileName?: string | null, download = false): string | null {
    if (!key || !isR2Configured()) return null;
    const windowMs = WA_MEDIA_LINK_SECONDS * 1000;
    return presignR2({
        bucket: messagesBucket(), key, method: "GET", expiresSec: WA_MEDIA_LINK_SECONDS * 2,
        signedAt: new Date(Math.floor(Date.now() / windowMs) * windowMs),
        cacheSeconds: WA_MEDIA_LINK_SECONDS,
        downloadName: download ? fileName ?? key.split("/").pop() : undefined,
    });
}

/** Is this number spam? One flag per NUMBER across calls and messages: a mark
 *  on either side counts, so a new call or message arrives already hidden. */
export async function isSpamNumber(phone: string): Promise<boolean> {
    const [msg, call] = await Promise.all([
        prisma.message.findFirst({ where: { phone, spam: true }, select: { id: true } }),
        prisma.call.findFirst({ where: { phone, spam: true }, select: { id: true } }),
    ]);
    return !!(msg || call);
}

/**
 * Mark / clear a number as spam — the one switch behind the Call Log, Messages
 * and customer profile buttons. Marks every call and message of the number,
 * blocks / unblocks it at Meta on every number of ours it has written to, and
 * on marking deletes its kept files from R2 for good (Not Spam brings the
 * messages back, not the files). A block Meta refuses (no message in the last
 * 24 hours) is retried when that number next writes in.
 */
export async function setNumberSpam(phone: string, spam: boolean): Promise<{ meta: number; metaError: string | null; filesDeleted: number }> {
    await prisma.$transaction([
        prisma.message.updateMany({ where: { phone }, data: { spam } }),
        prisma.call.updateMany({ where: { phone }, data: { spam } }),
    ]);
    const numbers = await prisma.message.findMany({
        where: { phone, direction: "IN", businessNumberId: { not: null } },
        distinct: ["businessNumberId"],
        select: { businessNumberId: true },
    });
    let meta = 0;
    let metaError: string | null = null;
    for (const n of numbers) {
        try {
            await setWaUserBlocked(phone, spam, n.businessNumberId!);
            meta++;
        } catch (e) {
            metaError ??= e instanceof Error ? e.message : String(e);
        }
    }
    const filesDeleted = spam ? await deleteSpamFiles(phone) : 0;
    return { meta, metaError, filesDeleted };
}

/** Delete a spam number's inbound files from R2 and clear the links; the
 *  message line itself ("[image]") stays. A file R2 refuses is left linked. */
export async function deleteSpamFiles(phone: string): Promise<number> {
    if (!isR2Configured()) return 0;
    const rows = await prisma.message.findMany({
        where: { phone, spam: true, direction: "IN", mediaKey: { not: null } },
        select: { id: true, mediaKey: true },
    });
    const done: number[] = [];
    for (const r of rows) {
        try {
            await deleteR2(messagesBucket(), r.mediaKey!);
            done.push(r.id);
        } catch (e) {
            console.error("[messages] spam file delete failed", r.mediaKey, e);
        }
    }
    if (done.length) await prisma.message.updateMany({ where: { id: { in: done } }, data: { mediaKey: null } });
    return done.length;
}

/** Store the customer messages in one webhook change. Duplicates (Meta retries) are skipped. */
export async function ingestInbound(
    value: WaChangeValue,
    /** Told about each stored, non-spam message — the webhook pushes staff phones. */
    onStored?: (m: { phone: string; name: string; text: string }) => void,
): Promise<number> {
    const names = new Map((value.contacts ?? []).map((c) => [c.wa_id ?? "", c.profile?.name ?? null]));
    let stored = 0;
    for (const m of value.messages ?? []) {
        if (!m.id || !m.from) continue;
        if (await prisma.message.findUnique({ where: { externalId: m.id }, select: { id: true } })) continue;

        const phone = phoneMatchKey(m.from);
        const owner = phone ? (await ownersByPhone([phone])).get(phone) ?? null : null;
        // A supplier is blocked both ways: we never send them a bill, and what
        // they send is dropped — not stored, no inbox, no push, no auto-reply.
        if (await isSupplierAccount(owner?.accountId)) continue;
        const spam = phone ? await isSpamNumber(phone) : false;

        // A reply to one of our messages: carry its bill (and ticket) over.
        const repliedTo = m.context?.id
            ? await prisma.message.findUnique({
                where: { externalId: m.context.id },
                select: { billKind: true, billRefId: true },
            })
            : null;
        const text = inboundBody(m);
        const at = metaTime(m.timestamp);
        const senderName = names.get(m.from) ?? null;
        const route = phone && !spam
            ? await routeInbound({ phone, text, menuPick: m.interactive?.button_reply?.id ?? m.interactive?.list_reply?.id ?? null, offerText: m.text?.body ?? m.image?.caption ?? m.video?.caption ?? null, at, owner, senderName, businessNumberId: value.metadata?.phone_number_id ?? null })
            : null;
        const conv = route?.conv ?? null;
        const ticketId = conv?.topic === "TICKET" ? conv.ticketId : null;

        // A spam number's files are not kept. Its fresh message reopens Meta's
        // 24-hour block window, so a block that failed earlier is tried again.
        const media = spam ? NO_MEDIA : await keepInboundMedia(m, value.metadata?.phone_number_id ?? null);
        if (spam && phone && value.metadata?.phone_number_id) {
            await setWaUserBlocked(phone, true, value.metadata.phone_number_id)
                .catch((e) => console.error("[messages] spam re-block failed", phone, e));
        }

        try {
            const row = await prisma.message.create({
                data: {
                    channel: "WHATSAPP",
                    direction: "IN",
                    phone,
                    address: m.from,
                    senderName,
                    businessNumberId: value.metadata?.phone_number_id ?? null,
                    businessNumber: value.metadata?.display_phone_number ?? null,
                    kind: m.type ?? "text",
                    body: text,
                    ...media,
                    externalId: m.id,
                    replyToExternalId: m.context?.id ?? null,
                    billKind: repliedTo?.billKind ?? null,
                    billRefId: repliedTo?.billRefId ?? null,
                    ticketId,
                    conversationId: conv?.id ?? null,
                    spam,
                    occurredAt: at,
                },
            });
            stored++;
            // "STOP" / "START" on its own: no more offers on WhatsApp, or offers
            // again. Service messages (bills, repairs, due reminders) still go.
            const stopReply = phone && !spam ? readStopReply(text) : null;
            if (stopReply === "STOP") {
                await optOutMarketing({ channel: "WHATSAPP", key: phone!, personId: owner?.kind === "person" ? owner.id : null, source: "CUSTOMER" });
            } else if (stopReply === "START") {
                await optInMarketing("WHATSAPP", phone!);
            }
            if (phone && !spam) onStored?.({ phone, name: owner?.name ?? senderName ?? `+91 ${phone}`, text: text || "[message]" });

            // A bare "1" answering the menu is not worth a line in the ticket's history.
            if (ticketId && text && !route?.bareMenuPick) {
                await logMessageToTicket({
                    ticketId,
                    authorName: senderName ?? owner?.name ?? "Customer",
                    text,
                    direction: "IN",
                    occurredAt: at,
                    messageId: row.id,
                });
            }
            if (conv) await touchConversation(conv.id, at);
            if (route?.afterStore) await route.afterStore();
        } catch (e) {
            // Lost a race with a concurrent retry of the same message — fine.
            if ((e as { code?: string })?.code !== "P2002") throw e;
        }
    }
    return stored;
}

/**
 * Messages staff sent from the WhatsApp Business app on the phone (coexistence
 * number, webhook field `smb_message_echoes`). Stored like a staff reply — our
 * own outgoing line on the customer's thread — so the inbox shows both sides.
 * No push, no alert, no auto-reply; Meta charges nothing for an echo.
 * Duplicates (Meta retries) are skipped by the message id.
 */
export async function ingestEchoes(value: WaChangeValue): Promise<number> {
    let stored = 0;
    const numberId = value.metadata?.phone_number_id ?? null;
    for (const m of value.message_echoes ?? []) {
        if (!m.id || !m.to) continue;
        if (await prisma.message.findUnique({ where: { externalId: m.id }, select: { id: true } })) continue;
        const phone = phoneMatchKey(m.to);
        if (!phone) continue;
        const at = metaTime(m.timestamp);
        const conv = await conversationForStaff(phone, at);
        const ticketId = conv.topic === "TICKET" ? conv.ticketId : null;
        const media = await keepInboundMedia(m, numberId);
        try {
            await prisma.message.create({
                data: {
                    channel: "WHATSAPP",
                    direction: "OUT",
                    phone,
                    address: phone,
                    senderName: "Phone app",
                    businessNumberId: numberId,
                    businessNumber: value.metadata?.display_phone_number ?? null,
                    kind: m.type ?? "text",
                    body: inboundBody(m),
                    ...media,
                    externalId: m.id,
                    replyToExternalId: m.context?.id ?? null,
                    ticketId,
                    conversationId: conv.id,
                    spam: await isSpamNumber(phone),
                    status: "sent",
                    occurredAt: at,
                },
            });
            await touchConversation(conv.id, at);
            stored++;
        } catch (e) {
            if ((e as { code?: string })?.code !== "P2002") throw e;
        }
    }
    return stored;
}

const STATUS_RANK: Record<string, number> = { sent: 1, delivered: 2, read: 3, failed: 4 };

/** Delivered / read / failed ticks for messages we sent. Never moves backwards. */
export async function applyStatuses(value: WaChangeValue): Promise<void> {
    for (const s of value.statuses ?? []) {
        if (!s.id || !s.status || !(s.status in STATUS_RANK)) continue;
        const row = await prisma.message.findUnique({
            where: { externalId: s.id },
            select: { id: true, status: true, billKind: true, billRefId: true },
        });
        if (!row) continue;
        if ((STATUS_RANK[row.status ?? ""] ?? 0) >= STATUS_RANK[s.status]) continue;
        const at = metaTime(s.timestamp);
        const error = s.status === "failed"
            ? (s.errors?.[0]?.message ?? s.errors?.[0]?.title ?? "failed").slice(0, 500)
            : null;
        await prisma.message.update({
            where: { id: row.id },
            data: {
                status: s.status,
                ...(s.status === "delivered" ? { deliveredAt: at } : {}),
                ...(s.status === "read" ? { readAt: at } : {}),
                ...(error ? { error } : {}),
            },
        });
        // The bill's own record shows a failed WhatsApp too.
        if (error && row.billKind && row.billRefId != null) {
            await prisma.billNotification.updateMany({
                where: { kind: row.billKind, refId: row.billRefId },
                data: { waStatus: "failed", waError: error },
            });
        }
    }
}

/** Record a bill message we just sent, so the customer's thread shows it. Never throws. */
export async function recordBillMessage(args: {
    mobile10: string;
    externalId: string;
    billKind: string;
    billRefId: number;
    body: string;
}): Promise<void> {
    try {
        const isTicketMsg = isTicketBillKind(args.billKind);
        const ticketId = isTicketMsg ? args.billRefId : null;
        const phone = phoneMatchKey(args.mobile10);
        const conv = phone ? await currentConversation(phone) : null;
        await prisma.message.create({
            data: {
                channel: "WHATSAPP",
                direction: "OUT",
                phone: phoneMatchKey(args.mobile10),
                address: args.mobile10,
                businessNumberId: (await conversationNumberId()) ?? null,
                kind: "template",
                body: args.body,
                externalId: args.externalId,
                billKind: args.billKind,
                billRefId: args.billRefId,
                ticketId,
                conversationId: conv?.id ?? null,
                status: "sent",
                occurredAt: new Date(),
            },
        });
        if (ticketId) {
            await logMessageToTicket({
                ticketId,
                authorName: "System",
                text: args.body,
                direction: "OUT",
                occurredAt: new Date(),
            });
        }
    } catch (e) {
        console.error("[messages] could not record bill message", e);
    }
}

/**
 * True while Meta still accepts a free-text reply to this customer. The window
 * belongs to the pair (our number, customer), so it is read off the customer's
 * latest message — and that message's number is the one the reply goes from.
 */
export async function replyWindowOpen(phone: string): Promise<{ open: boolean; closesAt: Date | null; fromNumberId: string | null }> {
    const last = await prisma.message.findFirst({
        where: { phone, direction: "IN" },
        orderBy: { occurredAt: "desc" },
        select: { occurredAt: true, businessNumberId: true },
    });
    if (!last) return { open: false, closesAt: null, fromNumberId: null };
    const closesAt = new Date(last.occurredAt.getTime() + REPLY_WINDOW_MS);
    return { open: closesAt.getTime() > Date.now(), closesAt, fromNumberId: last.businessNumberId };
}

export class ReplyRefusedError extends Error {}

export type OutgoingMedia = { key: string; type: string; name: string; size: number };

/** Where a staff upload goes. Keys are ours, so a reply can only attach a file
 *  this server handed out an upload link for (prefix + phone checked). */
export function outgoingMediaKey(phone: string, fileName: string): string {
    const safe = fileName.replace(/[^A-Za-z0-9._-]+/g, "_").slice(-80) || "file";
    return `out/${phone}/${Date.now().toString(36)}-${safe}`;
}

/** Refuse a file Meta would refuse, before anything is uploaded. */
export function checkOutgoingMedia(type: string, size: number): string | null {
    const limit = WA_SEND_LIMIT_BYTES[waMediaTypeFor(type)];
    if (size <= 0) return "Empty file.";
    if (size > limit) return `File is too large for WhatsApp (max ${Math.round(limit / 1024 / 1024)} MB for this kind).`;
    return null;
}

/** Send a staff reply on WhatsApp and store it on the customer's thread. */
/** `ticketId` — sent from a ticket screen (a deal): the line lands on that ticket even when the chat is not on it. */
export async function sendReply(args: { phone: string; text: string; userId: number; media?: OutgoingMedia | null; ticketId?: number }) {
    if (!(await isBillSendConfigured())) throw new ReplyRefusedError("WhatsApp sending is not set up on this server.");
    const { open, fromNumberId } = await replyWindowOpen(args.phone);
    if (!open) {
        throw new ReplyRefusedError("More than 24 hours since the customer last wrote. WhatsApp only allows an approved template now.");
    }
    // Old rows carry no number = the main one, the only one back then.
    const from = fromNumberId ?? (await otpWaNumber())?.phoneNumberId ?? null;
    const media = args.media ?? null;
    if (media) {
        if (!isR2Configured()) throw new ReplyRefusedError("File storage (R2) is not set up on this server.");
        if (!media.key.startsWith(`out/${args.phone}/`)) throw new ReplyRefusedError("That file does not belong to this chat.");
        const bad = checkOutgoingMedia(media.type, media.size);
        if (bad) throw new ReplyRefusedError(bad);
    }
    const externalId = media
        ? await sendMediaMessage({
            mobile10: args.phone,
            link: mediaLink(media.key)!,
            mime: media.type,
            caption: args.text || null,
            fileName: media.name,
            fromNumberId: from,
        })
        : await sendTextMessage(args.phone, args.text, from);
    const at = new Date();
    const conv = await conversationForStaff(args.phone, at);
    const ticketId = args.ticketId ?? (conv.topic === "TICKET" ? conv.ticketId : null);
    const row = await prisma.message.create({
        data: {
            channel: "WHATSAPP",
            direction: "OUT",
            phone: args.phone,
            address: args.phone,
            businessNumberId: from,
            kind: media ? waMediaTypeFor(media.type) : "text",
            body: media ? (args.text ? `[${waMediaTypeFor(media.type)}] ${args.text}` : `[${waMediaTypeFor(media.type)}]`) : args.text,
            ...(media ? { mediaKey: media.key, mediaType: media.type, fileName: media.name, mediaSize: media.size } : {}),
            externalId,
            ticketId,
            conversationId: conv.id,
            sentByUserId: args.userId,
            status: "sent",
            occurredAt: at,
        },
    });
    await touchConversation(conv.id, at);
    if (ticketId) {
        const staffUser = await prisma.user.findUnique({ where: { id: args.userId }, select: { name: true } });
        await logMessageToTicket({
            ticketId,
            authorName: staffUser?.name ?? "Staff",
            text: args.text || (media ? `[${waMediaTypeFor(media.type)}]` : "Message"),
            direction: "OUT",
            occurredAt: at,
            userId: args.userId,
            messageId: row.id,
        });
    }
    await afterStaffReply(args.phone, args.userId);
    return row;
}

/** What every staff reply does, on any channel, once its row is stored. */
export async function afterStaffReply(phone: string, userId: number): Promise<void> {
    // A reply answers what the customer wrote: their messages are read for the
    // whole shop, so the new-message popup closes everywhere.
    await prisma.message.updateMany({
        where: { phone, direction: { in: ["IN", "NOTE"] }, seenAt: null },
        data: { seenAt: new Date() },
    });
    // Replying puts you in the conversation: the first to reply owns it, anyone
    // else who replies joins as a helper, so the customer's next message pops
    // up for them too.
    const claim = await prisma.messageClaim.findUnique({ where: { phone } });
    if (!claim) {
        await prisma.messageClaim.create({ data: { phone, ownerUserId: userId } });
    } else if (claim.ownerUserId !== userId && !claim.helperUserIds.includes(userId)) {
        await prisma.messageClaim.update({
            where: { phone },
            data: { helperUserIds: [...claim.helperUserIds, userId] },
        });
    }
    void publishChangeServer(["messages"]);
}

/**
 * A staff note on a customer's chat that @mentions colleagues — never sent to
 * the customer. Stored as a Message with direction "NOTE" (seenAt = when a
 * mentioned person dealt with it). The chat passes to the people mentioned:
 * the first becomes owner, the rest helpers, and the writer steps OUT — no more
 * popups for them until someone mentions them back.
 */
export async function addMentionNote(args: { phone: string; text: string; userId: number; mentionIds: number[] }) {
    const ids = Array.from(new Set(args.mentionIds.filter((id) => id !== args.userId)));
    if (!ids.length) throw new ReplyRefusedError("Mention a colleague (type @ and pick a name).");
    const conv = await currentConversation(args.phone, { ignoreTimeout: true });
    const row = await prisma.message.create({
        data: {
            channel: "WHATSAPP",
            direction: "NOTE",
            phone: args.phone,
            conversationId: conv?.id ?? null,
            kind: "note",
            body: args.text,
            sentByUserId: args.userId,
            occurredAt: new Date(),
        },
    });
    await prisma.messageClaim.upsert({
        where: { phone: args.phone },
        create: { phone: args.phone, ownerUserId: ids[0], helperUserIds: ids.slice(1) },
        update: { ownerUserId: ids[0], helperUserIds: ids.slice(1) },
    });
    void publishChangeServer(["messages"]);
    return row;
}

// ── Who is handling a chat (MessageClaim) ─────────────────────────────────────────

export type ClaimView = {
    owner: { id: number; name: string };
    helpers: { id: number; name: string }[];
    /** When the chat last changed hands — the 10-minute hand-back counts from here too. */
    since: string;
};

/** Each number's claim with staff names — one query for the claims, one for the names. */
export async function claimsByPhone(phones: string[]): Promise<Map<string, ClaimView>> {
    const out = new Map<string, ClaimView>();
    const unique = Array.from(new Set(phones.filter(Boolean)));
    if (!unique.length) return out;
    const claims = await prisma.messageClaim.findMany({ where: { phone: { in: unique } } });
    if (!claims.length) return out;
    const ids = Array.from(new Set(claims.flatMap((c) => [c.ownerUserId, ...c.helperUserIds])));
    const users = await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } });
    const name = new Map(users.map((u) => [u.id, u.name]));
    for (const c of claims) {
        out.set(c.phone, {
            owner: { id: c.ownerUserId, name: name.get(c.ownerUserId) ?? "Staff" },
            helpers: c.helperUserIds.map((id) => ({ id, name: name.get(id) ?? "Staff" })),
            since: c.updatedAt.toISOString(),
        });
    }
    return out;
}

export type ClaimAction =
    | { action: "take" }
    | { action: "leave" }
    | { action: "invite"; userId: number }
    | { action: "handover"; userId: number };

/**
 * Change who handles a chat. "take" makes the caller owner (the old owner stays
 * on as a helper, so nobody silently loses a chat they were in); "handover"
 * passes ownership to someone else; "invite" adds a helper; "leave" takes the
 * caller off the helpers.
 */
export async function changeClaim(phone: string, callerId: number, a: ClaimAction): Promise<void> {
    const cur = await prisma.messageClaim.findUnique({ where: { phone } });
    const helpers = new Set(cur?.helperUserIds ?? []);
    let owner = cur?.ownerUserId ?? null;

    if (a.action === "take" || a.action === "handover") {
        const next = a.action === "take" ? callerId : a.userId;
        if (owner != null && owner !== next) helpers.add(owner);
        helpers.delete(next);
        owner = next;
    } else if (a.action === "invite") {
        if (owner == null) owner = callerId;
        if (a.userId !== owner) helpers.add(a.userId);
    } else {
        helpers.delete(callerId);
        if (!cur) return;
    }

    await prisma.messageClaim.upsert({
        where: { phone },
        create: { phone, ownerUserId: owner!, helperUserIds: [...helpers] },
        update: { ownerUserId: owner!, helperUserIds: [...helpers] },
    });
    void publishChangeServer(["messages"]);
}

/**
 * Raise a help or deal ticket from a message, or join it to an existing ticket.
 * Maps the conversation's unlinked messages to the ticket and logs them into ticket history.
 *
 * Raising is claim-first: the conversation row (or the message, when it has no
 * phone) is locked while the ticket is made, so a double click or two staff at
 * once cannot make two tickets — the second waits, finds the first one's ticket
 * and gets it back as `existing`, with no new note or notification.
 */
export async function ticketFromMessage(
    messageId: number,
    userId: number,
    existingTicketId?: number | null,
    kind: "help" | "deal" = "help"
): Promise<{ ticketId: number; existing: boolean }> {
    const msg = await prisma.message.findUnique({
        where: { id: messageId },
        select: { id: true, phone: true, body: true, senderName: true, occurredAt: true, conversationId: true },
    });
    if (!msg) throw new ReplyRefusedError("Message not found.");
    if (existingTicketId != null) {
        const target = await prisma.ticket.findUnique({
            where: { id: existingTicketId },
            select: { ticketStatus: { select: { isTerminal: true } } },
        });
        if (!target) throw new ReplyRefusedError(`Ticket #${existingTicketId} not found.`);
        if (target.ticketStatus?.isTerminal) throw new ReplyRefusedError(`Ticket #${existingTicketId} is closed — reopen it first, or raise a new one.`);
    }

    const owner = msg.phone ? (await ownersByPhone([msg.phone])).get(msg.phone) ?? null : null;
    const author = await buildActorSnapshot(userId);

    // The whole conversation goes onto the ticket — this one only, never the
    // number's older conversations. A message from before conversations existed
    // joins the open conversation (or starts one) so follow-ups stay on the ticket.
    let conversationId: number | null = null;
    if (msg.phone) {
        conversationId = msg.conversationId ?? (await conversationForStaff(msg.phone, new Date())).id;
        if (!msg.conversationId) await prisma.message.update({ where: { id: msg.id }, data: { conversationId } });
    }

    let ticketId: number;
    if (existingTicketId != null) {
        ticketId = existingTicketId;
    } else {
        const raised = await raiseTicketClaimed({ msg, conversationId, owner, author, kind });
        if (raised.existing) return raised;
        ticketId = raised.ticketId;
        if (kind === "deal") void notifyDealCreated(ticketId).catch((err) => console.error("[notify-deal] error:", err));
        else void notifyHelpCreated(ticketId).catch((err) => console.error("[notify-help] error:", err));
    }

    if (conversationId != null) await attachConversationToTicket(conversationId, ticketId, owner);
    else await prisma.message.update({ where: { id: msg.id }, data: { ticketId } });

    // The chat's own record that staff took it up — and the mark that answers
    // the customer for the follow-up popups (lastContactByPhone reads NOTE rows
    // of kind "ticket"). Born seen: it is not an @mention for anyone.
    if (msg.phone) {
        await prisma.message.create({
            data: {
                channel: "WHATSAPP",
                direction: "NOTE",
                phone: msg.phone,
                kind: "ticket",
                conversationId,
                body: existingTicketId ? `Linked to ticket #${ticketId}` : `${kind === "deal" ? "Deal" : "Help ticket"} #${ticketId} raised from this chat`,
                ticketId,
                sentByUserId: userId,
                seenAt: new Date(),
                occurredAt: new Date(),
            },
        });
    }

    void publishChangeServer(["messages", "tickets"]);
    return { ticketId, existing: false };
}

/**
 * Make the Help / Deal ticket under a row lock on the conversation (or the lone
 * message) and claim that row for it in the same transaction. A row already on
 * a ticket that still exists is handed back instead. Notifying and moving the
 * messages stay with the caller, after the commit.
 */
async function raiseTicketClaimed(a: {
    msg: { id: number; phone: string | null; body: string; senderName: string | null };
    conversationId: number | null;
    owner: CustomerOwner | null;
    author: Awaited<ReturnType<typeof buildActorSnapshot>>;
    kind: "help" | "deal";
}): Promise<{ ticketId: number; existing: boolean }> {
    const { msg, conversationId, owner, author, kind } = a;
    const pipeline = kind === "deal" ? await getDealsPipeline(prisma) : await getHelpPipeline(prisma);
    const entry = pipeline?.statuses.find((s) => s.isEntryPoint) ?? pipeline?.statuses[0];
    if (!pipeline || !entry) throw new ReplyRefusedError(kind === "deal" ? "Deals pipeline is not set up." : "Help Desk pipeline is not set up.");

    return prisma.$transaction(async (tx) => {
        const [row] = conversationId != null
            ? await tx.$queryRaw<{ ticketId: number | null }[]>`SELECT "ticketId" FROM "MessageConversation" WHERE id = ${conversationId} FOR UPDATE`
            : await tx.$queryRaw<{ ticketId: number | null }[]>`SELECT "ticketId" FROM "Message" WHERE id = ${msg.id} FOR UPDATE`;
        // ticketId is a plain scalar — a deleted ticket leaves it dangling, so check it is still there.
        if (row?.ticketId != null && (await tx.ticket.findUnique({ where: { id: row.ticketId }, select: { id: true } }))) {
            return { ticketId: row.ticketId, existing: true };
        }

        let ticketId: number;
        if (kind === "deal") {
            const subject = msg.body.split("\n")[0].slice(0, 120) || "WhatsApp lead";
            const ticket = await tx.ticket.create({
                data: {
                    sourceCounterId: await sourceCounterId(tx),
                    pipelineId: pipeline.id,
                    status: entry.id,
                    title: subject,
                    priority: "MEDIUM",
                    notes: msg.body,
                    createdBy: author,
                    deal: {
                        create: {
                            contactName: owner?.name ?? msg.senderName ?? null,
                            phone: msg.phone,
                            personId: owner?.kind === "person" ? owner.id : null,
                            companyId: owner?.kind === "company" ? owner.id : null,
                            source: "WHATSAPP",
                        },
                    },
                },
                select: { id: true, status: true },
            });
            await tx.ticketLog.create({
                data: { ticketId: ticket.id, status: ticket.status, note: "Deal lead created from a WhatsApp message", author },
            });
            ticketId = ticket.id;
        } else {
            const subject = msg.body.split("\n")[0].slice(0, 120) || "WhatsApp message";
            const ticket = await tx.ticket.create({
                data: {
                    sourceCounterId: await sourceCounterId(tx),
                    pipelineId: pipeline.id,
                    status: entry.id,
                    title: subject,
                    category: "OTHER",
                    notes: msg.body,
                    createdBy: author,
                    help: {
                        create: {
                            contactName: owner?.name ?? msg.senderName ?? null,
                            phone: msg.phone,
                            personId: owner?.kind === "person" ? owner.id : null,
                            companyId: owner?.kind === "company" ? owner.id : null,
                            inquiryType: "OTHER",
                            subject,
                        },
                    },
                },
                select: { id: true, status: true },
            });
            await tx.ticketLog.create({
                data: { ticketId: ticket.id, status: ticket.status, note: "Help ticket raised from a WhatsApp message", author },
            });
            ticketId = ticket.id;
        }

        // The claim itself — anyone queued on the lock now sees this ticket.
        if (conversationId != null) await tx.messageConversation.update({ where: { id: conversationId }, data: { topic: "TICKET", ticketId } });
        else await tx.message.update({ where: { id: msg.id }, data: { ticketId } });
        return { ticketId, existing: false };
    });
}

/** A WhatsApp photo / file shown on a ticket timeline line (signed 1-hour links). */
export type LogMedia = { mediaUrl: string | null; downloadUrl: string | null; mediaType: string | null; fileName: string | null };

/**
 * The attachment behind each WhatsApp line of one ticket's timeline, by log id.
 * One read: the ticket's messages that carry a file. A line points at its
 * message by `data.messageId`; older lines (written before that) are matched
 * by time, since a WhatsApp line is stamped with its message's time.
 */
export async function ticketLogMedia(
    ticketId: number,
    logs: { id: number; createdAt: Date; author: unknown; data?: unknown }[],
): Promise<Map<number, LogMedia>> {
    const out = new Map<number, LogMedia>();
    const wa = logs.filter((l) => isChatLogChannel((l.author as { channel?: string } | null)?.channel));
    if (!wa.length) return out;
    const files = await prisma.message.findMany({
        where: { ticketId, mediaKey: { not: null } },
        select: { id: true, occurredAt: true, mediaKey: true, mediaType: true, fileName: true },
    });
    if (!files.length) return out;
    const byId = new Map(files.map((f) => [f.id, f]));
    const byTime = new Map(files.map((f) => [f.occurredAt.getTime(), f]));
    for (const l of wa) {
        const id = (l.data as { messageId?: number } | null)?.messageId;
        const f = (id != null ? byId.get(id) : undefined) ?? byTime.get(l.createdAt.getTime());
        if (!f) continue;
        out.set(l.id, {
            mediaUrl: mediaLink(f.mediaKey),
            downloadUrl: mediaLink(f.mediaKey, f.fileName, true),
            mediaType: f.mediaType, fileName: f.fileName,
        });
    }
    return out;
}

type LogAuthor = { userId?: number | null; userName?: string; avatarUrl?: string | null; channel?: string };

/**
 * Lines written by the WhatsApp code carry only a name and staff id, not a
 * photo. Fill the current photo in at read time — staff by id, the customer's
 * own lines from their Person record — so old lines get it too. Two small reads. Shared by the help, repair and deal ticket screens.
 */
export async function ticketLogAvatars<T extends { author: unknown }>(logs: T[], personId: number | null): Promise<T[]> {
    const authorOf = (l: T) => (l.author ?? {}) as LogAuthor;
    const missing = logs.filter((l) => !authorOf(l).avatarUrl);
    if (!missing.length) return logs;
    const staffIds = [...new Set(missing.map((l) => authorOf(l).userId).filter((v): v is number => v != null))];
    const customerLines = personId != null && missing.some((l) => { const a = authorOf(l); return isChatLogChannel(a.channel) && a.userId == null && a.userName !== "System"; });
    const [users, person] = await Promise.all([
        staffIds.length ? prisma.user.findMany({ where: { id: { in: staffIds } }, select: { id: true, avatarUrl: true } }) : [],
        customerLines ? prisma.person.findUnique({ where: { id: personId! }, select: { avatarUrl: true } }) : null,
    ]);
    const photo = new Map(users.map((u) => [u.id, u.avatarUrl]));
    return logs.map((l) => {
        const a = authorOf(l);
        if (a.avatarUrl) return l;
        const url = a.userId != null ? photo.get(a.userId)
            : isChatLogChannel(a.channel) && a.userName !== "System" ? person?.avatarUrl : null;
        return url ? { ...l, author: { ...a, avatarUrl: url } } : l;
    });
}
