---
name: project_cost_method_open_issues
description: Cost methods are FIFO + Last Inward only since 2026-12-13 (WA/SA/MA retired, FIFO default); release needs live's WA rows moved to FIFO BEFORE the counter release; what is still open.
type: project
---

**Owner, 2026-12-12:** *"retire the WA, SA, MA and default FIFO"* — then *"yes go, do all"*.
Built 2026-12-13 (migration `20261213000000_cost_method_fifo_li`), not yet released:

- `enum CostMethod` = `FIFO | LAST_INWARD`; company default FIFO. One list in
  `src/shared/lib/constants/inventory.ts` (`COST_METHODS`, labels, default).
- FIFO at stock ≤ 0 → last inward rate (was no cost; 864 products on live).
- A SALE_RETURN is not a cost lot (`NON_COST_INWARD_TYPES`) — 78 returns on 64
  products used to enter cost at the selling rate.
- BI uses a real FIFO replay (`inventory/lib/fifoReplay.ts`), no longer WA.
- Live before the change (read-only count 2026-12-12): 1,466 products on the
  company default (WA), 3 set to WA (445951, 784194, 952565), SKU 948466 on FIFO.

**Release trap — do this first.** The new Prisma client cannot decode a
`WEIGHTED_AVG` value. The migration fixes live, but it runs at the d_office deploy,
AFTER the counters update — in between, a counter reading OrgDefaults (any full-row
read) would error. So before the counter release, on live through the app:
Settings → company valuation method → **FIFO**, and on Update prices set 445951,
784194, 952565 to **FO**. Let the counters sync, then release. The migration's
UPDATE then finds nothing to move. Same for the dev server: until then it errors on
OrgDefaults against live.

**Still open (owner: not now):**
1. Old purchase bills' freight was ×1.18 (354 / 472 / 590) — probably ₹ + 18% GST
   with no input credit taken.
2. The 4 moved freight bills (PV-930789/808/819/832, ₹2,360) were allocated on
   Costing as No GST on 2026-12-12.

**Moot with the methods:** MA's double GST (Σ amount is GST-incl since 22 Sep 2026)
and MA's two meanings. If an average method ever returns, compute from
Σ(inQty × rate), never Σ amount.

**Why:** each was confirmed against live data, so it does not need re-finding.

**How to apply:** before touching cost methods, re-check against the code; never
re-add WA/SA/MA without the owner. Release in the order above.
