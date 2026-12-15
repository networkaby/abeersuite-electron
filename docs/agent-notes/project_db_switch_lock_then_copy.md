---
name: project_db_switch_lock_then_copy
description: DB1/DB2 switch freezes the primary before the copy (owner 2026-12-15); compare runs in the copy's report; untested on real databases.
type: project
---

Owner, 2026-12-15: "we need to freeze source db otherwise it will keep changing and we
can never have an equal level to switch. so we lock before copy."

The old "Lock for switch" compared against the last nightly copy and refused on 15 Dec
(JobRun 2445 vs 2444, a User updatedAt) — jobs and sign-ins write all day, so it could
never pass. Now "Lock and copy": read-only first, fresh copy, checksum compare inside
`/api/cron/db-copied` (curl --max-time 300 in backup.yml, maxDuration 300).

**Why:** a switch must never lose a save, and must be possible on a busy day.
**How to apply:** never untested on real DB1/DB2 as of 2026-12-15 — first real use is
the test. Shop cannot save for ~10 min + redeploy. The 30-min auto-unlock only fires
when the Databases card is read (page open polls every 15 s); keep the page open.
Counters keep pushing to the frozen primary until they re-read /api/counter/config;
their outbox now waits instead of dead-lettering (needs a counter release to reach them).
