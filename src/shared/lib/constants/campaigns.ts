/** A post past its time with a channel still to share pushes staff again after this many minutes. */
export const POST_REMINDER_EVERY_MIN = 30;

/** A phone not seen for this many days is left out of the "App notifications on" count (it likely uninstalled the app). */
export const PUSH_ACTIVE_DAYS = 90;

/** Customer segments (Campaigns → Audiences → Segments): spend levels by total
 *  posted sales, ever, in rupees. Top = at least TOP, Regular = at least
 *  REGULAR, Low = bought but under REGULAR. */
export const SEGMENT_SPEND_TOP_RUPEES = 50_000;
export const SEGMENT_SPEND_REGULAR_RUPEES = 5_000;

/** Customer segments: Active = bought within ACTIVE days, Slipping = last bought
 *  within LOST days but not ACTIVE, Lost = bought before that. */
export const SEGMENT_ACTIVE_DAYS = 90;
export const SEGMENT_LOST_DAYS = 365;

/** Customer segments: New = first purchase within NEW days; Repeat = at least
 *  REPEAT bills; Frequent = at least FREQUENT bills (ever). */
export const SEGMENT_NEW_DAYS = 30;
export const SEGMENT_REPEAT_BILLS = 2;
export const SEGMENT_FREQUENT_BILLS = 5;

/** Customer segments: "Warranty ending" = a sold item's warranty ends within this many days. */
export const SEGMENT_WARRANTY_DAYS = 30;

/** WhatsApp Broadcast: Meta's marketing rate per message in India, rupees, for
 *  the cost shown before Send. An estimate — check Meta's rate card (WhatsApp
 *  Manager → Insights) when it changes. Messages inside the 24-hour window are free. */
export const WA_MARKETING_RATE_RUPEES = 0.88;

/** WhatsApp Broadcast: customers messaged at once — keeps Meta's rate limit and the DB gentle. */
export const WA_BROADCAST_BATCH = 10;

/** Newsletter: emails sent per day, all newsletters together. Resend's free
 *  plan allows 100 a day for every mail we send, so this leaves room for bills,
 *  OTP and reminders (owner, 2026-12-08: Resend free for now, SES later). */
export const NEWSLETTER_DAILY_CAP = 80;

/** Newsletter: pause between two emails, ms — one at a time keeps Resend's rate limit (2 a second on free). */
export const NEWSLETTER_GAP_MS = 600;

/** Newsletter: product cards one newsletter may carry. */
export const NEWSLETTER_MAX_PRODUCTS = 6;
