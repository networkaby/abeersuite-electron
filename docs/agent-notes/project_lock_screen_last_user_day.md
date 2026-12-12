---
name: lock-screen-last-user-day
description: Signed-out lock screen shows the counter's last user's day, not general info only
type: project
---
Owner, 2026-12-13: shift open or closed, a counter has a last user. When there is no
sign-out card in sessionStorage (reload, restart, idle logout), TillCard reads
`/api/counter/last-user-day` — the newest `attendance_spans` row for this counter, then
`buildMyDay` for that user, cached 60 s in memory. Replaces the 2026-10-14 rule
"fully logged out → general information only".

**Why:** the card vanished on every reload; the data was already in the replica.
**How to apply:** don't reintroduce the general-only rule; the last user comes from
attendance spans, not the PC face roster or user_counter_pins (to be dropped).
