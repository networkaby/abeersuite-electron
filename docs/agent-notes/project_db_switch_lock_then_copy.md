---
name: project_db_switch_lock_then_copy
description: DB1/DB2 switch - Lock only locks and compares; the lock stays; mismatch = owner presses Copy, then Check match (owner 2026-12-16).
type: project
---

Owner, 2026-12-16, after a "Lock and copy" build (lock started the copy itself and
compared in the copy's report): "I am not agree with changes, let me lock normally and
tell me if matching; if not, tell me to use Copy into DB* now; maybe another button to
check match again."

Now: Lock = read-only + checksum compare, lock stays either way; mismatch message points
to "Copy into standby now"; "Check match" re-compares. No auto copy, no auto unlock.

**Why:** the owner wants each step by hand and visible. The auto version also could not
finish from localhost - the copy reports to APP_BASE_URL (the office site), never to the
page that started it.
**How to apply:** do not re-propose auto copy-after-lock. Untested on real DB1/DB2 as of
2026-12-16. The 2026-12-15 localhost run left unused `switch_lock_at / switch_ready_at /
switch_note` columns on live's `_db_switch` - harmless.
