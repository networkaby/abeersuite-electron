---
name: project_cost_method_open_issues
description: Cost-method problems found 2026-12-12 on SKU 948466 that are still open — MA double GST, sale return as a lot, FIFO at zero stock, two MA meanings, 9 old bills' freight in Purchase A/c.
type: project
---

Found while checking SKU 948466 (KOne Copier Paper A4 70gsm) on Update prices,
2026-12-12. The shipping fix (each purchase carries its own shipping, averaged
by the cost method — `getAdditionalCostByMethod`) shipped the same day. These
are still open; the owner said they are "not the core problem now":

1. **MONTHLY_AVG adds GST twice.** `resolveCost.ts` MA sums `InvStockLedger.amount`,
   and purchase vouchers from 22 Sep 2026 store `amount` WITH GST (×1.18 on
   948466), older ones without. The cost is grossed up by GST again → ~18% too
   high in any month that has purchases. Fix: Σ(inQty × rate), not Σ amount.
   Also check who else reads `amount` as a GST-free figure.
2. **Sale returns count as an inward lot at the SELLING rate** (948466: 29 Aug,
   1 @ 169.49 = ₹200 − GST). WA/SA/LI include it; LI would show the selling price
   as cost if a return were the latest stock-in.
3. **FIFO at stock ≤ 0 gives no cost** on Update prices (unitCost 0 → null).
4. **Two meanings of MONTHLY_AVG**: pricing = this calendar month else last
   purchase; valuation = latest month with purchases.
5. **BI treats FIFO / MA as WA** (`costBasis.ts`) without telling the user.
6. ~~Old bills' Shipping folded into Purchase A/c~~ — DONE 2026-12-12: only 4
   bills (₹2,360; PV-930789/808/819/832, Narmada Agencies) were affected — the
   Apr–Aug ones already posted to ledger 44. Moved on live with
   `src/scripts/move-purchase-shipping-to-freight.ts --apply` (owner's go), as
   No GST; they wait on Costing to be allocated.
7. The supplier's bill freight amounts (354 / 472 / 590) are exact ×1.18 —
   probably ₹ + 18% GST with no input credit taken on the old bills.

**Why:** each was confirmed against live data, so it does not need re-finding.

**How to apply:** before touching cost methods, re-check these against the code
(some may be fixed by then); propose them as one list, do not fix unasked.
