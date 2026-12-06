// Quick replies — the rules shared by the settings page, its API and the chat box.
// Pure text helpers, safe on both server and browser.

/** The settings page — its own sidebar tick both opens it and allows saving. */
export const QUICK_REPLIES_PAGE = "/office/settings/quick-replies";

/** One saved reply as the chat box needs it. */
export type QuickReplyOption = { id: number; shortcut: string; body: string };

/** What staff type after "/": lower-case letters, digits, "-" and "_", 1–30 long. */
export const QUICK_REPLY_SHORTCUT_RE = /^[a-z0-9_-]{1,30}$/;
export const QUICK_REPLY_BODY_MAX = 2000;

/** "/ Price List " → "price-list" — what the settings page saves. */
export function normaliseShortcut(raw: string): string {
    return raw.trim().replace(/^\/+/, "").toLowerCase().replace(/\s+/g, "-");
}

/**
 * The first name to put in `{name}`, or "" when the chat has no real name — a
 * fallback like "+91 98765 43210" or a bare number is not a name.
 */
export function firstNameOf(name: string | null | undefined): string {
    const first = (name ?? "").trim().split(/\s+/)[0] ?? "";
    return /\p{L}/u.test(first) && !first.startsWith("+") ? first : "";
}

/**
 * The reply's text with `{name}` filled in. With no name it goes quietly:
 * "Hi {name}, …" → "Hi, …", and "{name}, your …" at the start → "Your …".
 */
export function fillQuickReply(body: string, customerName: string | null | undefined): string {
    const first = firstNameOf(customerName);
    if (first) return body.replace(/\{name\}/gi, first);
    const opening = /^\s*\{name\}[,.!:;]?\s*/i;
    const rest = opening.test(body) ? body.replace(opening, "").replace(/^\p{Ll}/u, (c) => c.toUpperCase()) : body;
    return rest.replace(/ ?\{name\}/gi, "");
}
