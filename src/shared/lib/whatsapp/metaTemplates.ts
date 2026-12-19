import "server-only";
import QRCode from "qrcode";
import { appSetting } from "@/shared/lib/settings/appSettings.server";
import { META_GRAPH } from "@/shared/lib/constants/meta";
import { billsWaNumber, mainWaToken, waTokenForNumber, waTokenForWaba } from "./waNumbers";
import {
    WA_APP_LINK,
    WA_BILL_LINK_BASE,
    WA_CALL_BUTTON,
    bodyFieldOrder,
    hasImageHeader,
    sampleValuesFor,
    toMetaBody,
    hasCopyCodeButton,
    isAutoReplyKind,
    type WaFieldValues,
    type WaTemplateDraft,
    type WaAnyKind,
    type WaTemplateCategory,
} from "./billTemplates";
import { MetaApiError, isWaRefused, postWaMessage } from "./waSendOutcome";

/**
 * Meta Cloud API calls for the bill / receipt templates: submit a template for
 * approval, read its approval status, and send a bill with it.
 *
 * Same Meta account and token as the OTP sender (sendWhatsApp.ts). Templates
 * belong to the WhatsApp Business Account, not the phone number, hence:
 *   META_WA_BUSINESS_ACCOUNT_ID   WABA id, Meta dashboard → WhatsApp → API setup
 * The token needs `whatsapp_business_management` (templates) as well as
 * `whatsapp_business_messaging` (sending).
 *
 * Category is UTILITY: a bill is a transaction message, and Meta charges the
 * utility rate for it. A custom template may be MARKETING — an offer for
 * WhatsApp Broadcast; dressing an offer up as UTILITY is against Meta's rules
 * and Meta re-files it anyway (owner agreed 2026-12-08). Language is English only (owner, 2026-10-06).
 */

const GRAPH = META_GRAPH;
const LANG = "en";

/** Bills, reminders and new chats go out from the number switched to "Use for
 *  bills" (WhatsAppNumber, waNumbers.ts); templates live in its account. */
export async function conversationNumberId(): Promise<string | undefined> {
    return (await billsWaNumber())?.phoneNumberId;
}
export const billWabaId = async () => (await billsWaNumber())?.wabaId;

export async function isTemplateApiConfigured(): Promise<boolean> {
    const n = await billsWaNumber();
    return Boolean(n && (await waTokenForNumber(n.phoneNumberId)));
}
export async function isBillSendConfigured(): Promise<boolean> {
    return isTemplateApiConfigured();
}

type GraphError = { error?: { message?: string; error_user_msg?: string } };

const NO_TOKEN = "No WhatsApp token — App Settings → WhatsApp → Access token, or the number's own token.";

/** One Graph call; throws with Meta's own wording on failure. `token` = the
 *  number's / account's token (waNumbers.ts); default the main token. */
async function graph<T>(path: string, init?: { method?: string; body?: unknown; token?: string }): Promise<T> {
    const tok = init?.token ?? (await mainWaToken());
    if (!tok) throw new MetaApiError(NO_TOKEN);
    const res = await fetch(`${GRAPH}/${path}`, {
        method: init?.method ?? "GET",
        headers: { Authorization: `Bearer ${tok}`, "Content-Type": "application/json" },
        body: init?.body ? JSON.stringify(init.body) : undefined,
        cache: "no-store",
    });
    const text = await res.text().catch(() => "");
    let json: (T & GraphError) | null = null;
    try {
        json = JSON.parse(text);
    } catch {
        /* non-JSON — handled below */
    }
    if (!res.ok || !json || json.error) {
        const e = json?.error;
        throw new MetaApiError(e?.error_user_msg || e?.message || `Meta answered ${res.status}: ${text.slice(0, 200)}`);
    }
    return json;
}

/** Send one message as a number — the given one, else the bills number — with
 *  that number's own token (or the main one). Returns Meta's message id; a
 *  failure says whether Meta refused it or the result is unclear. */
async function sendFrom(fromNumberId: string | null | undefined, body: unknown): Promise<string> {
    const from = fromNumberId || (await conversationNumberId());
    if (!from) throw new MetaApiError('No WhatsApp number is switched to "Use for bills" — App Settings → WhatsApp numbers.', "refused");
    const token = (await waTokenForNumber(from)) ?? (await mainWaToken());
    if (!token) throw new MetaApiError(NO_TOKEN, "refused");
    return postWaMessage(`${GRAPH}/${from}/messages`, token, body);
}

/** The shop's Meta app (loginapi) — Settings → App Settings, else .env; read when
 *  needed so a server without it says so instead of calling Meta with an empty id. */
export const metaAppId = async () => (await appSetting("META_APP_ID")) || "";
export const META_APP_ID_MISSING = "META_APP_ID is not set (Settings → App Settings or .env).";

/**
 * Upload a sample picture for a photo-header template. Meta wants a handle from
 * its Resumable Upload API (app-level), not a link, as the header example.
 */
async function uploadHeaderSample(bytes: Uint8Array, mime: string): Promise<string> {
    const appId = await metaAppId();
    if (!appId) throw new Error(META_APP_ID_MISSING);
    const session = await graph<{ id: string }>(`${appId}/uploads?file_length=${bytes.byteLength}&file_type=${encodeURIComponent(mime)}`, { method: "POST" });
    const res = await fetch(`${GRAPH}/${session.id}`, {
        method: "POST",
        headers: { Authorization: `OAuth ${await mainWaToken()}`, file_offset: "0" },
        body: Buffer.from(bytes),
        cache: "no-store",
    });
    const json = (await res.json().catch(() => null)) as ({ h?: string } & GraphError) | null;
    if (!res.ok || !json?.h) throw new Error(json?.error?.message || `Meta upload failed (${res.status})`);
    return json.h;
}

/** A sample UPI QR for Meta's reviewer — the real one is made per request. */
async function sampleQrPng(): Promise<Uint8Array> {
    const buf = await QRCode.toBuffer("upi://pay?pa=shop@upi&pn=Shop&am=1250.00&cu=INR", { type: "png", width: 640, margin: 4 });
    return new Uint8Array(buf);
}

/** The example photo of a photo-header kind. */
async function samplePhoto(kind: WaAnyKind): Promise<Uint8Array> {
    if (kind !== "COUPON") return sampleQrPng();
    const { sampleCouponCard } = await import("@/modules/coupons/lib/couponCard");
    return new Uint8Array(await (await sampleCouponCard()).arrayBuffer());
}

/** Meta's component list for a draft — optional photo header, body, the
 *  optional URL buttons and a Call us button (last, so the View button
 *  stays index 0 when sending). */
async function components(kind: WaAnyKind, draft: WaTemplateDraft) {
    const order = bodyFieldOrder(draft.body);
    const samples = sampleValuesFor(kind);
    const list: unknown[] = [];
    if (hasImageHeader(kind)) {
        const handle = await uploadHeaderSample(await samplePhoto(kind), "image/png");
        list.push({ type: "HEADER", format: "IMAGE", example: { header_handle: [handle] } });
    }
    list.push({
        type: "BODY",
        text: toMetaBody(draft.body.trim()),
        ...(order.length ? { example: { body_text: [order.map((k) => samples[k])] } } : {}),
    });
    const buttons: unknown[] = [];
    // First, so it is index 0 when sending (its kind has no View button).
    if (hasCopyCodeButton(kind)) buttons.push({ type: "COPY_CODE", example: samples.code });
    if (draft.viewButton?.trim()) {
        buttons.push({
            type: "URL",
            text: draft.viewButton.trim(),
            url: `${WA_BILL_LINK_BASE}{{1}}`,
            example: [`${WA_BILL_LINK_BASE}1042`],
        });
    }
    if (draft.appButton?.trim()) {
        buttons.push({ type: "URL", text: draft.appButton.trim(), url: WA_APP_LINK });
    }
    if (!isAutoReplyKind(kind)) {
        buttons.push({ type: "PHONE_NUMBER", text: WA_CALL_BUTTON.text, phone_number: WA_CALL_BUTTON.phone });
    }
    if (buttons.length) list.push({ type: "BUTTONS", buttons });
    return list;
}

/** Send a draft to Meta for approval. Meta answers PENDING (or sometimes
 *  APPROVED straight away for a clean utility template). */
export async function submitTemplate(
    kind: WaAnyKind,
    name: string,
    draft: WaTemplateDraft,
    waba: string,
    category: WaTemplateCategory = "UTILITY",
): Promise<{ id: string; status: string }> {
    const r = await graph<{ id: string; status: string }>(`${waba}/message_templates`, {
        method: "POST",
        body: { name, language: LANG, category, components: await components(kind, draft) },
        token: await waTokenForWaba(waba),
    });
    return { id: r.id, status: r.status };
}

export type MetaTemplateStatus = { status: string; rejectReason: string | null } | null;

/** Current approval status of a submitted template; null when Meta has no such name. */
export async function fetchTemplateStatus(name: string, waba: string): Promise<MetaTemplateStatus> {
    const r = await graph<{ data: { name: string; status: string; rejected_reason?: string }[] }>(
        `${waba}/message_templates?name=${encodeURIComponent(name)}&fields=name,status,rejected_reason`,
        { token: await waTokenForWaba(waba) },
    );
    const row = r.data.find((t) => t.name === name);
    if (!row) return null;
    const reason = row.rejected_reason && row.rejected_reason !== "NONE" ? row.rejected_reason : null;
    return { status: row.status, rejectReason: reason };
}

/**
 * Send one bill / receipt with an APPROVED template. `values` fills the body's
 * fields; `linkCode` goes into the View button's URL. Returns Meta's message id.
 */
export async function sendBillTemplate(args: {
    mobile10: string;
    name: string;
    approved: WaTemplateDraft;
    values: WaFieldValues;
    /** Last part of the View button URL: a voucher id, or t<ticketId>. */
    linkCode: string;
    /** The code behind the Copy code button, for a kind with one (hasCopyCodeButton). */
    copyCode?: string;
    /** Public https link to the photo, for a template with a photo header. */
    headerImage?: string;
    /** Send from this number (a test at another account); default the bills number. */
    fromNumberId?: string | null;
}): Promise<string> {
    const order = bodyFieldOrder(args.approved.body);
    const comps: unknown[] = [];
    if (args.headerImage) {
        comps.push({ type: "header", parameters: [{ type: "image", image: { link: args.headerImage } }] });
    }
    if (order.length) {
        comps.push({ type: "body", parameters: order.map((k) => ({ type: "text", text: args.values[k] || "—" })) });
    }
    // Only the View button carries a variable; the app button's URL is fixed.
    if (args.approved.viewButton?.trim()) {
        comps.push({ type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: args.linkCode }] });
    }
    if (args.copyCode) {
        comps.push({ type: "button", sub_type: "copy_code", index: "0", parameters: [{ type: "coupon_code", coupon_code: args.copyCode }] });
    }
    return sendFrom(args.fromNumberId, {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: `+91${args.mobile10}`,
        type: "template",
        template: { name: args.name, language: { code: LANG }, components: comps },
    });
}

/**
 * Send a free-text reply. Meta accepts one only inside the 24-hour window that
 * opens when the customer last wrote to us — the caller checks that first
 * (customerMessages.ts `replyWindowOpen`). Returns Meta's message id.
 */
export async function sendTextMessage(mobile10: string, text: string, fromNumberId?: string | null): Promise<string> {
    return sendFrom(fromNumberId, {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: `+91${mobile10}`,
        type: "text",
        text: { body: text, preview_url: false },
    });
}

/**
 * A free text with an "Open in app" button under it. Outside a template WhatsApp
 * allows one link button and no call button. A text past the button message's
 * 1024 characters, or one Meta refuses, goes as plain text; an unclear result is
 * thrown — the customer may already have it. `photo` goes on top; its `plainText`
 * is what goes when the photo cannot, so it must say what the photo says.
 */
export async function sendTextWithAppButton(mobile10: string, text: string, fromNumberId?: string | null, photo?: { link: string; plainText: string }): Promise<string> {
    if (text.length <= 1024) {
        try {
            return await sendFrom(fromNumberId, {
                messaging_product: "whatsapp",
                recipient_type: "individual",
                to: `+91${mobile10}`,
                type: "interactive",
                interactive: {
                    type: "cta_url",
                    ...(photo ? { header: { type: "image", image: { link: photo.link } } } : {}),
                    body: { text },
                    action: { name: "cta_url", parameters: { display_text: "Open in app", url: WA_APP_LINK } },
                },
            });
        } catch (e) {
            if (!isWaRefused(e)) throw e;
            console.error("[whatsapp] button message refused, sending plain text", e);
        }
    }
    return sendTextMessage(mobile10, photo?.plainText ?? text, fromNumberId);
}

export type WaMenuOption = { id: string; title: string; description?: string };

/** Cut to `max` characters (emoji-safe), ending with … when shortened. */
function clip(s: string, max: number): string {
    const chars = Array.from(s.trim());
    return chars.length <= max ? chars.join("") : `${chars.slice(0, max - 1).join("")}…`;
}

/**
 * Send a tap-to-pick menu (inside the 24-hour window, like a free-text reply).
 * Up to 3 options go as reply buttons, up to 10 as a list; more throws — the
 * caller sends a typed menu instead. Meta's limits: button title 20, list row
 * title 24, row description 72, body 1024 characters. Returns Meta's message id.
 */
export async function sendInteractiveMenu(mobile10: string, body: string, options: WaMenuOption[], fromNumberId?: string | null): Promise<string> {
    if (options.length < 1 || options.length > 10) throw new Error("A WhatsApp menu takes 1 to 10 options");
    const interactive =
        options.length <= 3
            ? {
                  type: "button",
                  body: { text: clip(body, 1024) },
                  action: { buttons: options.map((o) => ({ type: "reply", reply: { id: o.id, title: clip(o.title, 20) } })) },
              }
            : {
                  type: "list",
                  body: { text: clip(body, 1024) },
                  action: {
                      button: "Choose",
                      sections: [
                          {
                              title: "Choose one",
                              rows: options.map((o) => {
                                  const desc = o.description ?? (Array.from(o.title).length > 24 ? o.title : undefined);
                                  return { id: o.id, title: clip(o.title, 24), ...(desc ? { description: clip(desc, 72) } : {}) };
                              }),
                          },
                      ],
                  },
              };
    return sendFrom(fromNumberId, { messaging_product: "whatsapp", recipient_type: "individual", to: `+91${mobile10}`, type: "interactive", interactive });
}

/**
 * Block / unblock a number on one of our WhatsApp numbers. Blocked, they cannot
 * message that number and we cannot message them. Meta allows a block only
 * within 24 hours of their last message to it; an unblock any time.
 */
export async function setWaUserBlocked(mobile10: string, blocked: boolean, numberId: string): Promise<void> {
    await graph(`${numberId}/block_users`, {
        method: blocked ? "POST" : "DELETE",
        body: { messaging_product: "whatsapp", block_users: [{ user: `+91${mobile10}` }] },
        token: await waTokenForNumber(numberId),
    });
}

export type WaMediaType = "image" | "video" | "audio" | "document";

/** Which WhatsApp message type a file goes out as. Meta takes only JPEG/PNG as
 *  "image" and MP4/3GPP as "video"; anything else is sent as a document. */
export function waMediaTypeFor(mime: string): WaMediaType {
    if (mime === "image/jpeg" || mime === "image/png") return "image";
    if (mime === "video/mp4" || mime === "video/3gpp") return "video";
    if (/^audio\/(aac|amr|mpeg|mp4|ogg)/.test(mime)) return "audio";
    return "document";
}

/**
 * Send a photo / file / voice note / video by link (a short-lived signed R2
 * URL — Meta fetches it at once). Same 24-hour rule as text. Returns Meta's id.
 */
export async function sendMediaMessage(args: {
    mobile10: string;
    link: string;
    mime: string;
    caption?: string | null;
    fileName?: string | null;
    fromNumberId?: string | null;
}): Promise<string> {
    const type = waMediaTypeFor(args.mime);
    const media: Record<string, string> = { link: args.link };
    if (args.caption && type !== "audio") media.caption = args.caption;
    if (type === "document" && args.fileName) media.filename = args.fileName;
    return sendFrom(args.fromNumberId, { messaging_product: "whatsapp", recipient_type: "individual", to: `+91${args.mobile10}`, type, [type]: media });
}

/** A customer's attachment: Meta's media id → its bytes and type. `numberId` =
 *  the number it was sent to, whose token can read it. */
export async function downloadWaMedia(mediaId: string, numberId?: string | null): Promise<{ bytes: ArrayBuffer; mime: string; size: number }> {
    const token = await waTokenForNumber(numberId);
    const info = await graph<{ url?: string; mime_type?: string; file_size?: number }>(mediaId, { token });
    if (!info.url) throw new Error("Meta gave no media URL");
    const res = await fetch(info.url, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
    if (!res.ok) throw new Error(`Meta media download failed (${res.status})`);
    const bytes = await res.arrayBuffer();
    return { bytes, mime: info.mime_type?.split(";")[0].trim() || "application/octet-stream", size: bytes.byteLength };
}

/** Set or change a Connected number's 2-step PIN (no old PIN needed — the token's
 *  admin rights are enough). Used later by Register if the number is ever re-added. */
export async function setWaTwoStepPin(phoneNumberId: string, pin: string): Promise<void> {
    await graph<{ success?: boolean }>(phoneNumberId, { method: "POST", body: { pin }, token: await waTokenForNumber(phoneNumberId) });
}

/** Register a cloud number with its 2-step PIN — the step that takes it from
 *  Pending to Connected (WhatsApp Manager has no button for it). The PIN is set
 *  here on first registration; keep it, Meta asks for it on any re-register. */
export async function registerWaPhoneNumber(phoneNumberId: string, pin: string): Promise<void> {
    await graph<{ success?: boolean }>(`${phoneNumberId}/register`, {
        method: "POST",
        body: { messaging_product: "whatsapp", pin },
        token: await waTokenForNumber(phoneNumberId),
    });
}
