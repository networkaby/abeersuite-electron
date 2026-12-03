/**
 * In-app chat — "Chat with us" in the website portal and the shop app. The
 * customer's messages land in CRM → Messages beside WhatsApp (channel APP) and
 * staff replies go back as a free push notification, never a paid WhatsApp
 * message (modules/message/lib/appChat.ts).
 */

/** How often an open chat screen asks for new staff replies (only while on view). */
export const APP_CHAT_POLL_MS = 10_000;
/** How long the header's unread dot keeps its last answer before asking again. */
export const APP_CHAT_UNREAD_CACHE_MS = 60_000;
/** Messages the chat screen shows on opening (newest, oldest first on screen). */
export const APP_CHAT_PAGE = 100;
/** Longest text a customer may send in one message. */
export const APP_CHAT_TEXT_MAX = 2000;
/** Largest photo / PDF a customer may attach. */
export const APP_CHAT_FILE_MAX_BYTES = 10 * 1024 * 1024;
/** File types a customer may attach: photos and PDFs. */
export const APP_CHAT_FILE_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"] as const;
/** At most this many customer messages per minute — stops a stuck button or a script. */
export const APP_CHAT_SENDS_PER_MINUTE = 15;
