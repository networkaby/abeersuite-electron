// ── Every scheduled job in the project, in one list ──────────────────────────
// Administration → Scheduled shows one row per entry: what it does, when it
// runs, and (from JobRun, written by recordJobRun in jobRuns.ts) its last run.
// Adding a timer anywhere in the project? Add it here and wrap its run with
// recordJobRun, or the page will not know it exists.
//
// Client-safe: no server imports.

/** How a job is woken. Drives the "next run" time on the page. */
export type JobSchedule =
    /** cron-job.org → /api/cron/communications: every 30 min, 08:00–20:00 IST. */
    | { kind: "office30" }
    /** Once a day at this IST time (Vercel cron, vercel.json). */
    | { kind: "daily"; hh: number; mm: number }
    /** Every hour at :30 IST (GitHub Actions, backup-scheduled.yml, on the UTC hour). */
    | { kind: "hourly" }
    /** Follows another job; no clock of its own. */
    | { kind: "after"; what: string };

export type ScheduledJob = {
    key: string;
    label: string;
    /** What it does, in a line. */
    does: string;
    module: string;
    /** Who wakes it, shown beside the timing. */
    by: string;
    schedule: JobSchedule;
    /** The page where it is set up, if any. */
    href?: string;
};

const OFFICE30: JobSchedule = { kind: "office30" };
const BY_COMMS = "cron-job.org";

export const SCHEDULED_JOBS: ScheduledJob[] = [
    { key: "googlePosts", label: "Google posts", does: "Posts that are due go to the Google Business Profile.", module: "Campaigns", by: BY_COMMS, schedule: OFFICE30, href: "/office/campaigns/posts" },
    { key: "facebookPosts", label: "Facebook posts", does: "Posts that are due go to the Facebook Page.", module: "Campaigns", by: BY_COMMS, schedule: OFFICE30, href: "/office/campaigns/posts" },
    { key: "instagramPosts", label: "Instagram posts", does: "Posts that are due go to Instagram.", module: "Campaigns", by: BY_COMMS, schedule: OFFICE30, href: "/office/campaigns/posts" },
    { key: "blogPosts", label: "Blog posts", does: "Posts that are due go to the blog.", module: "Campaigns", by: BY_COMMS, schedule: OFFICE30, href: "/office/campaigns/posts" },
    { key: "postReminders", label: "Post reminders", does: "Staff get a reminder for posts shared by hand.", module: "Campaigns", by: BY_COMMS, schedule: OFFICE30, href: "/office/campaigns/posts" },
    { key: "campaigns", label: "Scheduled broadcasts", does: "App notifications and WhatsApp broadcasts whose time has come go out.", module: "Campaigns", by: BY_COMMS, schedule: OFFICE30, href: "/office/campaigns" },
    { key: "newsletters", label: "Newsletters", does: "Scheduled newsletters start, and sending ones get today's share of emails (daily cap).", module: "Campaigns", by: BY_COMMS, schedule: OFFICE30, href: "/office/campaigns/newsletter" },
    { key: "dueReminders", label: "Due reminders", does: "WhatsApp reminders to customers with dues.", module: "CRM", by: BY_COMMS, schedule: OFFICE30, href: "/office/crm/due-reminders" },
    { key: "emailReminders", label: "Email reminders", does: "Abandoned-cart and payment-pending emails.", module: "Shop", by: BY_COMMS, schedule: OFFICE30 },
    { key: "counterQueue", label: "Counter queue", does: "App notifications and emails queued by the counters go out.", module: "POS", by: BY_COMMS, schedule: OFFICE30 },
    { key: "googleReviews", label: "Google reviews sync", does: "New and changed Google reviews are copied in.", module: "CRM", by: BY_COMMS, schedule: OFFICE30 },
    { key: "statusAutoMoves", label: "Ticket auto-moves", does: "Tickets left long enough in a status move on.", module: "Repairing", by: BY_COMMS, schedule: OFFICE30 },
    { key: "recurringTasks", label: "Recurring tasks", does: "EMI, rent, recharges that fall due become Work Board tasks.", module: "Administration", by: BY_COMMS, schedule: OFFICE30, href: "/office/administration/recurring" },
    { key: "backup", label: "Nightly backup", does: "Full database backup to GitHub and Dropbox.", module: "Settings", by: "Vercel", schedule: { kind: "daily", hh: 22, mm: 0 }, href: "/office/settings/backup-restore" },
    { key: "backupDue", label: "Backup check", does: "Runs an extra backup when the Backup schedule says one is due.", module: "Settings", by: "GitHub", schedule: { kind: "hourly" }, href: "/office/settings/backup-restore" },
    { key: "dbCopy", label: "Staging copy", does: "The night's backup is copied into the staging database.", module: "Settings", by: "GitHub", schedule: { kind: "after", what: "the nightly backup" } },
    { key: "stockCheck", label: "Stock check", does: "Repairs stock totals that drift from their entries; rechecks published products.", module: "Inventory", by: "Vercel", schedule: { kind: "daily", hh: 2, mm: 30 } },
];

export const SCHEDULED_JOB_KEYS = SCHEDULED_JOBS.map((j) => j.key);

const IST_MS = 330 * 60_000;

/** The next time this job is woken after `now`, or null when it has no clock. */
export function nextJobRun(s: JobSchedule, now: Date): Date | null {
    // Work in "IST wall clock as UTC" so date maths is plain.
    const ist = new Date(now.getTime() + IST_MS);
    const at = (d: Date) => new Date(d.getTime() - IST_MS);
    const day = (add: number, hh: number, mm: number) =>
        new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + add, hh, mm));
    switch (s.kind) {
        case "daily": {
            const today = day(0, s.hh, s.mm);
            return at(today > ist ? today : day(1, s.hh, s.mm));
        }
        case "hourly":
            // GitHub's "0 * * * *" is on the UTC hour, i.e. :30 past in IST.
            return new Date(Math.floor(now.getTime() / 3_600_000) * 3_600_000 + 3_600_000);
        case "office30": {
            const mins = ist.getUTCHours() * 60 + ist.getUTCMinutes();
            const next = Math.floor(mins / 30) * 30 + 30;
            if (next < 8 * 60) return at(day(0, 8, 0));
            if (next > 20 * 60) return at(day(1, 8, 0));
            return at(day(0, 0, next));
        }
        case "after":
            return null;
    }
}

/** "Every 30 min, 08:00–20:00" and friends, for the row. */
export function jobScheduleText(s: JobSchedule): string {
    switch (s.kind) {
        case "office30": return "Every 30 min, 08:00–20:00";
        case "daily": return `Daily ${String(s.hh).padStart(2, "0")}:${String(s.mm).padStart(2, "0")}`;
        case "hourly": return "Every hour at :30";
        case "after": return `After ${s.what}`;
    }
}
