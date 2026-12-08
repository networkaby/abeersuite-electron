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
