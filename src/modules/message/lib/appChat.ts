import "server-only";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { phoneMatchKey } from "@/shared/lib/format";
import { publishChangeServer } from "@/shared/lib/realtime/serverPublish";
import { sendPushToPerson } from "@/shared/lib/push/sendPush";
import { getOrganisation } from "@/shared/lib/org/getOrganisation";
import { isSupplierAccount } from "@/shared/lib/whatsapp/notifyBill";
import { isR2Configured } from "@/shared/lib/storage/r2";
import {
    APP_CHAT_FILE_MAX_BYTES,
    APP_CHAT_FILE_TYPES,
    APP_CHAT_PAGE,
    APP_CHAT_SENDS_PER_MINUTE,
} from "@/shared/lib/constants/appChat";
import {
    afterStaffReply,
    checkOutgoingMedia,
    closeConversation,
    conversationForStaff,
    currentConversation,
    isNewConversationCommand,
    isSpamNumber,
    logMessageToTicket,
    mediaLink,
    openConversation,
    ownersByPhone,
    ReplyRefusedError,
    touchConversation,
    type OutgoingMedia,
} from "@/modules/message/lib/customerMessages";

/**
 * In-app chat — "Chat with us" in the website portal and the shop app.
 *
 * No table of its own: a customer's app message is a `Message` row with
 * channel APP, filed under their main phone number exactly like a WhatsApp
 * message, so CRM → Messages shows it in the same chat (unread, claim,
 * conversation, ticket, spam all as for WhatsApp). A staff reply on APP is a
 * Message row too, announced by a free push notification — never a paid
 * WhatsApp message, and no WhatsApp fallback (owner, 2026-12-04).
 *
 * The customer sees only the APP rows of their own numbers.
 */

export const APP_CHANNEL = "APP";
/** Where a chat notification's tap lands (proxy.ts maps it to the app screen). */
export const APP_CHAT_URL = "/portal/chat";

/** Anything the customer should be told instead of a generic failure. */
export class AppChatError extends Error {}

type Identity = { personId: number; name: string; phone: string | null; phones: string[] };

/** The signed-in customer: their name, main number (match key) and every number. */
async function identity(personId: number): Promise<Identity> {
    const person = await prisma.person.findUnique({
        where: { id: personId },
        select: { name: true, phones: { select: { phone: true, isPrimary: true }, orderBy: { id: "asc" } } },
    });
    const sorted = [...(person?.phones ?? [])].sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary));
    const phones = Array.from(new Set(sorted.map((p) => phoneMatchKey(p.phone)).filter((k): k is string => !!k)));
    return { personId, name: person?.name ?? "Customer", phone: phones[0] ?? null, phones };
}

/** "[image] caption" → "caption" — the stored body names the kind for the staff list. */
function captionOf(body: string, hasMedia: boolean): string {
    return hasMedia ? body.replace(/^\[\w+\]\s?/, "") : body;
}

export type AppChatMessage = {
    id: number;
    at: string;
    /** Written by the customer (true) or by staff (false). */
    mine: boolean;
    text: string;
    sentBy: string | null;
    mediaUrl: string | null;
    mediaType: string | null;
    fileName: string | null;
    /** Staff side only: the customer has opened it. */
    seen: boolean;
};

/**
 * The customer's chat: the newest APP_CHAT_PAGE messages, or only those after
 * `afterId` (the screen's poll). Opening it marks staff replies read, so the
 * inbox shows "read".
 */
export async function listCustomerChat(personId: number, afterId?: number): Promise<{ hasPhone: boolean; messages: AppChatMessage[] }> {
    const me = await identity(personId);
    if (!me.phone) return { hasPhone: false, messages: [] };
    const rows = await prisma.message.findMany({
        where: {
            phone: { in: me.phones },
            channel: APP_CHANNEL,
            direction: { in: ["IN", "OUT"] },
            ...(afterId ? { id: { gt: afterId } } : {}),
        },
        orderBy: { id: "desc" },
        take: APP_CHAT_PAGE,
        select: {
            id: true, occurredAt: true, direction: true, body: true, sentByUserId: true,
            mediaKey: true, mediaType: true, fileName: true, readAt: true,
        },
    });
    rows.reverse();

    const unread = rows.filter((r) => r.direction === "OUT" && !r.readAt).map((r) => r.id);
    if (unread.length) {
        await prisma.message.updateMany({ where: { id: { in: unread } }, data: { readAt: new Date(), status: "read" } });
        void publishChangeServer(["messages"]);
    }

    const staffIds = Array.from(new Set(rows.map((r) => r.sentByUserId).filter((v): v is number => v != null)));
    const staff = staffIds.length ? await prisma.user.findMany({ where: { id: { in: staffIds } }, select: { id: true, name: true } }) : [];
    // First name only — the customer needs to know who, not the full record.
    const firstName = new Map(staff.map((u) => [u.id, u.name.split(/\s+/)[0]]));

    return {
        hasPhone: true,
        messages: rows.map((r) => ({
            id: r.id,
            at: r.occurredAt.toISOString(),
            mine: r.direction === "IN",
            text: captionOf(r.body, !!r.mediaKey),
            sentBy: r.direction === "OUT" ? (r.sentByUserId != null ? firstName.get(r.sentByUserId) ?? null : null) : null,
            mediaUrl: mediaLink(r.mediaKey),
            mediaType: r.mediaType,
            fileName: r.fileName,
            seen: r.direction === "IN" ? false : !!r.readAt,
        })),
    };
}

/** Staff replies the customer has not opened yet — the header's dot. */
export async function customerChatUnread(personId: number): Promise<number> {
    const me = await identity(personId);
    if (!me.phones.length) return 0;
    return prisma.message.count({
        where: { phone: { in: me.phones }, channel: APP_CHANNEL, direction: "OUT", readAt: null },
    });
}

/** Where a customer's upload goes — under their own number, so a send can only name their file. */
export function customerMediaKey(phone: string, fileName: string): string {
    const safe = fileName.replace(/[^A-Za-z0-9._-]+/g, "_").slice(-80) || "file";
    return `app/${phone}/${Date.now().toString(36)}-${safe}`;
}

/** Refuse a file the chat does not take, before anything is uploaded. */
export function checkCustomerMedia(type: string, size: number): string | null {
    if (!(APP_CHAT_FILE_TYPES as readonly string[]).includes(type)) return "Only photos (JPG, PNG) and PDF files can be sent.";
    if (size <= 0) return "That file is empty.";
    if (size > APP_CHAT_FILE_MAX_BYTES) return `File is too large (max ${Math.round(APP_CHAT_FILE_MAX_BYTES / 1024 / 1024)} MB).`;
    return null;
}

/** The customer's main number — the upload route needs it for the key. */
export async function customerChatPhone(personId: number): Promise<string | null> {
    return (await identity(personId)).phone;
}

const kindOf = (type: string) => (type.startsWith("image/") ? "image" : "document");

/**
 * A customer's app message: stored like an incoming WhatsApp message (its
 * conversation, ticket, spam), then the staff inbox is told. Returns the stored
 * row and, when staff should be pushed, what to push (the route sends it after
 * answering). No automatic reply — the WhatsApp ticket menu is a paid send.
 */
export async function ingestAppMessage(args: { personId: number; text: string; media?: OutgoingMedia | null }) {
    const me = await identity(args.personId);
    if (!me.phone) throw new AppChatError("Add your mobile number in My Profile to chat with us.");
    const phone = me.phone;
    const media = args.media ?? null;
    if (media) {
        if (!isR2Configured()) throw new AppChatError("Files cannot be sent right now. Type your message instead.");
        if (!media.key.startsWith(`app/${phone}/`)) throw new AppChatError("That file does not belong to this chat.");
        const bad = checkCustomerMedia(media.type, media.size);
        if (bad) throw new AppChatError(bad);
    }

    const since = new Date(Date.now() - 60_000);
    const recent = await prisma.message.count({ where: { phone, channel: APP_CHANNEL, direction: "IN", occurredAt: { gte: since } } });
    if (recent >= APP_CHAT_SENDS_PER_MINUTE) throw new AppChatError("Too many messages in a minute. Please wait a moment.");

    const owner = (await ownersByPhone([phone])).get(phone) ?? null;
    // A supplier is kept out of the customer inbox, as on WhatsApp.
    if (await isSupplierAccount(owner?.accountId)) throw new AppChatError("Chat is not available for this account. Please call the shop.");
    const spam = await isSpamNumber(phone);

    const at = new Date();
    const text = args.text.trim();
    if (isNewConversationCommand(text)) await closeConversation(phone, "CUSTOMER");
    const conv = (await currentConversation(phone, { at })) ?? (await openConversation(phone, "NEW", at));
    const ticketId = conv.topic === "TICKET" ? conv.ticketId : null;
    const kind = media ? kindOf(media.type) : "text";

    const row = await prisma.message.create({
        data: {
            channel: APP_CHANNEL,
            direction: "IN",
            phone,
            address: `person:${me.personId}`,
            senderName: me.name,
            kind,
            body: media ? (text ? `[${kind}] ${text}` : `[${kind}]`) : text,
            ...(media ? { mediaKey: media.key, mediaType: media.type, fileName: media.name, mediaSize: media.size } : {}),
            ticketId,
            conversationId: conv.id,
            spam,
            occurredAt: at,
        },
    });
    await touchConversation(conv.id, at);
    if (ticketId) {
        await logMessageToTicket({
            ticketId,
            authorName: owner?.name ?? me.name,
            text: text || `[${kind}]`,
            direction: "IN",
            occurredAt: at,
            messageId: row.id,
            channel: APP_CHANNEL,
        });
    }
    void publishChangeServer(["messages"]);
    const push = spam ? null : { phone, name: owner?.name ?? me.name, text: text || (kind === "image" ? "[photo]" : "[file]"), channel: APP_CHANNEL };
    return { id: row.id, push };
}

/** Whether staff can reach this number in the app, and whether a reply would buzz the customer's phone. */
export async function appReachability(phone: string): Promise<{ personId: number | null; notify: boolean }> {
    const owner = (await ownersByPhone([phone])).get(phone) ?? null;
    if (owner?.kind !== "person") return { personId: null, notify: false };
    const subs = await prisma.pushSubscription.count({ where: { personId: owner.id } });
    return { personId: owner.id, notify: subs > 0 };
}

/**
 * A staff reply in the app: stored on the customer's thread, then a free push
 * notification to every device of the customer. Never WhatsApp — a customer
 * with notifications off sees it when they next open the chat.
 */
export async function sendAppReply(args: { phone: string; text: string; userId: number; media?: OutgoingMedia | null; ticketId?: number }) {
    const { personId } = await appReachability(args.phone);
    if (!personId) throw new ReplyRefusedError("This number is not a customer with an app or portal account. Reply on WhatsApp.");
    const media = args.media ?? null;
    if (media) {
        if (!isR2Configured()) throw new ReplyRefusedError("File storage (R2) is not set up on this server.");
        if (!media.key.startsWith(`out/${args.phone}/`)) throw new ReplyRefusedError("That file does not belong to this chat.");
        const bad = checkOutgoingMedia(media.type, media.size);
        if (bad) throw new ReplyRefusedError(bad);
    }
    const at = new Date();
    const conv = await conversationForStaff(args.phone, at);
    const ticketId = args.ticketId ?? (conv.topic === "TICKET" ? conv.ticketId : null);
    const kind = media ? kindOf(media.type) : "text";
    const row = await prisma.message.create({
        data: {
            channel: APP_CHANNEL,
            direction: "OUT",
            phone: args.phone,
            address: `person:${personId}`,
            kind,
            body: media ? (args.text ? `[${kind}] ${args.text}` : `[${kind}]`) : args.text,
            ...(media ? { mediaKey: media.key, mediaType: media.type, fileName: media.name, mediaSize: media.size } : {}),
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
            text: args.text || `[${kind}]`,
            direction: "OUT",
            occurredAt: at,
            userId: args.userId,
            messageId: row.id,
            channel: APP_CHANNEL,
        });
    }
    await afterStaffReply(args.phone, args.userId);
    return { row, personId };
}

/** The notification for a staff reply. Never throws (sendPushToPerson). */
export async function pushAppReply(personId: number, messageId: number, text: string, hasMedia: boolean): Promise<void> {
    await sendPushToPerson(personId, {
        title: getOrganisation().brandName,
        body: (text || (hasMedia ? "Sent you a file" : "New message")).slice(0, 200),
        url: APP_CHAT_URL,
        tag: "app-chat",
        refType: "chat",
        refId: String(messageId),
    });
}
