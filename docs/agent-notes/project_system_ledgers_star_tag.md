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
- Live: deploy the migration, wait until **every counter** runs this build, then run
  `src/scripts/rename-system-ledgers.ts` (report, then `--apply`). An old counter looks for the
  plain names and breaks after the rename.
- Owner still has to tag "Exp Freight Inward (Purchase Courier)" `Freight Charges*` and create or tag
  `Discount Received*` on live.
