# System jobs

Jobs that run by themselves on a timer, with nobody pressing a button. The live list,
with last run and what is waiting, is **Administration → Scheduled → System jobs**.
Source of truth: `src/modules/administration/lib/scheduledJobs.ts` — update this page when that list changes.

All times are India time. These jobs are called only on the live site — on a dev
server every job shows "Not run yet".

| Job | Module | When | Woken by | What it does |
|---|---|---|---|---|
| Google posts | Campaigns | Every 30 min, 08:00–20:00 | cron-job.org | Posts that are due go to the Google Business Profile. |
| Facebook posts | Campaigns | Every 30 min, 08:00–20:00 | cron-job.org | Posts that are due go to the Facebook Page. |
| Instagram posts | Campaigns | Every 30 min, 08:00–20:00 | cron-job.org | Posts that are due go to Instagram. |
| Blog posts | Campaigns | Every 30 min, 08:00–20:00 | cron-job.org | Posts that are due go to the blog. |
| Post reminders | Campaigns | Every 30 min, 08:00–20:00 | cron-job.org | Staff get a reminder for posts shared by hand (stories, WhatsApp). |
| Scheduled campaigns | Campaigns | Every 30 min, 08:00–20:00 | cron-job.org | App notifications whose time has come go out. |
| Due reminders | Campaigns | Every 30 min, 08:00–20:00 (sends once a day at its send time) | cron-job.org | WhatsApp reminders to customers with dues. |
| Email reminders | Shop | Every 30 min, 08:00–20:00 | cron-job.org | Abandoned-cart and payment-pending emails. |
| Counter queue | POS | Every 30 min, 08:00–20:00 | cron-job.org | App notifications and emails queued by the counters go out. |
| Google reviews sync | CRM | Every 30 min, 08:00–20:00 | cron-job.org | New and changed Google reviews are copied in. |
| Ticket auto-moves | Repairing | Every 30 min, 08:00–20:00 | cron-job.org | Tickets left long enough in a status move on (unless the customer wrote). |
| Recurring tasks | Administration | Every 30 min, 08:00–20:00 | cron-job.org | EMI, rent, recharges that fall due become Work Board tasks. |
| Nightly backup | Settings | Daily 22:00 | Vercel | Full database backup to GitHub and Dropbox. |
| Backup check | Settings | Every hour at :30 | GitHub | Runs an extra backup when the Backup schedule says one is due. |
| Staging copy | Settings | After the nightly backup | GitHub | The night's backup is copied into the staging database. |
| Stock check | Inventory | Daily 02:30 | Vercel | Rewrites any product's saved stock that no longer equals opening + its stock entries (SKUs logged), then re-judges every Published product so one held Pending by a wrong total goes live. |

## On the Scheduled page

- **List** — each job shows its schedule, next run, and what it would act on if it ran now ("2 posts due now").
- **Timeline** — daily jobs at their time; Staging copy just after each backup; and each
  half-hourly job (posts, post reminders, campaigns, email reminders) plus Backup check
  at its next run **only when it has work waiting**. Counter queue, due-reminder runs,
  recurring tasks and ticket moves show item by item at the run that handles them.
  Google reviews sync and Stock check only find work while running, so nothing waits for them.
