---
name: project_system_ledgers_star_tag
description: System ledgers end in * and posting finds them by name or unique Tag, with no fallback; live rename waits for every counter to update.
type: project
---

Since 2026-12-12 every ledger the app posts to on its own has one system name ending in `*`
(list: `src/shared/lib/accountancy/systemLedgers.ts`). Posting matches **name or `Account.tag`**
(tag wins) and has **no fallback** — a missing one refuses the voucher with a toast naming the
ledger to create or tag. The owner chose `*` in the name itself; printing it is fine because no
party-facing voucher shows it (invoice charge rows strip it).

**Why:** a ledger named differently ("Exp Freight Inward (Purchase Courier)") silently sent purchase
shipping into Purchase A/c, so it never reached the Costing page.

**How to apply:**
- Never reintroduce name lists or "fold into body" fallbacks; add a purpose to `SYSTEM_LEDGER` instead.
- **Live done 2026-12-12 evening, counters closed:** migrations `service_sac_code` + `account_tag`
  applied by hand, 12 ledgers renamed with `*`, ledger 44 "Exp Freight Inward (Purchase Courier)"
  tagged `Freight Charges*`, ledger 34 "Income Discount Received" tagged `Discount Received*`.
  Live is now AHEAD of the counters: the counter release must go out before any counter opens
  (an old counter halts on the new columns and finds no plain-named ledgers).
