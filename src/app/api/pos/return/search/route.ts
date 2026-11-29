// GET /api/pos/return/search
//
// Two lookup modes, both return the same `FoundInvoice[]` shape so the
// PosReturnDialog UI is uniform:
//
//   ?q=POS-…/SV-…  — voucher-reference substring search (cashier types it)
//   ?customerId=N  — every POS/SALE InvVoucher for that customer account
//                    (used when the customer has lost the original receipt)
//
// Returns POS + SALE InvVouchers only — never SALE_RETURN (no return of a
// return) and never DRAFT/CANCELLED/deleted rows. The `id` and per-line
// `id` in the response point to InvVoucher / InvVoucherLine since the
// 2026-05-24 Invoice→InvVoucher consolidation; the field names are kept
// for client-side API back-compat — the dialog treats them as opaque IDs.

import { prisma } from "@/shared/lib/prisma/prismaClient";
import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/shared/lib/auth/permissions";
import { handleApiError } from "@/shared/lib/api";
import { readSettlement } from "@/shared/lib/accountancy/settlement";
import { lineReturnKey } from "@/modules/accountancy/lib/saleReturnGuard";
import { BUNDLE_CLAWBACK_CHARGE_KIND } from "@/modules/inventory/lib/bundles";

export async function GET(req: NextRequest) {
    const { response } = await requireAuth();
    if (response) return response;

    const url        = new URL(req.url);
    const q          = url.searchParams.get("q")?.trim() ?? "";
    const customerId = url.searchParams.get("customerId");

    if (!q && !customerId) {
        return NextResponse.json({ error: "Pass either q=<invoice#> or customerId=<accountId>" }, { status: 400 });
    }
    if (q && q.length < 2) {
        return NextResponse.json({ error: "Enter at least 2 characters" }, { status: 400 });
    }

    try {
        const vouchers = await prisma.voucherDetail.findMany({
            where: {
                // 5D-8 status + 5D-11 type + party (5D-4) + voucher-number
                // search (5D-6) all resolve via the spine.
                universalVoucher: {
                    type:      { in: ["POS", "SALE"] },
                    status:    "POSTED",
                    ...(customerId
                        ? { partyAccountId: Number(customerId) }
                        : { voucherNo: { contains: q, mode: "insensitive" } }),
                },
            },
            orderBy: { universalVoucher: { date: "desc" } },   // 5D-10
            take:    10,
            include: {
                universalVoucher: { select: { partyAccountId: true, voucherNo: true, date: true } },   // 5D-4 party + 5D-6 ref + 5D-10 date
                // SALE_RETURN children of this voucher — for the dialog's "already returned" guard & prior claw-backs
                refReturns: {
                    where:  { universalVoucher: { status: "POSTED" } },
                    select: { id: true, totalAmount: true, universalVoucherId: true, settlementJson: true, universalVoucher: { select: { voucherNo: true } } },
                },
            },
        });
        // 5D-4: resolve party ledger names from each row's spine partyAccountId.
        const partyAcctIds = [...new Set(vouchers.map((v) => v.universalVoucher?.partyAccountId).filter((x): x is number => x != null))];
        const partyAcctById = new Map(
            (partyAcctIds.length === 0 ? [] : await prisma.account.findMany({ where: { id: { in: partyAcctIds } }, select: { id: true, name: true } }))
                .map((a) => [a.id, a]),
        );
        // Phase 5 5C: goods lines hang off the spine — batch-load + group by spine id.
        const uvIds = vouchers.map((v) => v.universalVoucherId).filter((x): x is number => x != null);
        const allLines = await prisma.voucherInventoryLine.findMany({
            where:   { universalVoucherId: { in: uvIds } },
            select:  {
                id: true, universalVoucherId: true, productId: true, description: true,
                quantity: true, rate: true, taxRate: true, taxAmount: true, amount: true,
                discountAmt: true, bundleDiscountAmt: true, kitGroupId: true, bundleId: true, bundleName: true,
                product: { select: { id: true, name: true, sku: true } },
            },
        });
        const linesByUv = new Map<number, typeof allLines>();
        for (const l of allLines) {
            const arr = linesByUv.get(l.universalVoucherId) ?? [];
            arr.push(l); linesByUv.set(l.universalVoucherId, arr);
        }
        const linesFor = (v: { universalVoucherId: number | null }) =>
            v.universalVoucherId != null ? (linesByUv.get(v.universalVoucherId) ?? []) : [];

        // Already-returned qty per `(productId, kitGroupId)`, across every prior POSTED SALE_RETURN
        // of each voucher — isolates kit component lines from loose standalone lines.
        const returnUvIds = [...new Set(vouchers.flatMap((v) => v.refReturns.map((r) => r.universalVoucherId).filter((id): id is number => id != null)))];
        const returnLines = returnUvIds.length === 0 ? [] : await prisma.voucherInventoryLine.findMany({
            where:  { universalVoucherId: { in: returnUvIds } },
            select: { universalVoucherId: true, productId: true, kitGroupId: true, quantity: true },
        });
        const returnedByKeyUv = new Map<number, Map<string, number>>();
        const returnedByProdUv = new Map<number, Map<number, number>>();
        for (const l of returnLines) {
            const qty = Number(l.quantity);
            const k = lineReturnKey(l.productId, l.kitGroupId);
            const byKey = returnedByKeyUv.get(l.universalVoucherId) ?? new Map<string, number>();
            byKey.set(k, (byKey.get(k) ?? 0) + qty);
            returnedByKeyUv.set(l.universalVoucherId, byKey);

            const byProd = returnedByProdUv.get(l.universalVoucherId) ?? new Map<number, number>();
            byProd.set(l.productId, (byProd.get(l.productId) ?? 0) + qty);
            returnedByProdUv.set(l.universalVoucherId, byProd);
        }
        const returnedQtyForLine = (v: (typeof vouchers)[number], line: (typeof allLines)[number]) => {
            const vLines = linesFor(v);
            const hasKits = vLines.some((x) => x.kitGroupId != null);
            const prodCount = vLines.filter((x) => x.productId === line.productId).length;
            const k = lineReturnKey(line.productId, line.kitGroupId);
            return v.refReturns.reduce((sum, r) => {
                if (r.universalVoucherId == null) return sum;
                const byKey = returnedByKeyUv.get(r.universalVoucherId);
                if (byKey?.has(k)) return sum + (byKey.get(k) ?? 0);
                if (!hasKits && prodCount === 1) {
                    return sum + (returnedByProdUv.get(r.universalVoucherId)?.get(line.productId) ?? 0);
                }
                return sum;
            }, 0);
        };
        const priorClawBackFor = (v: (typeof vouchers)[number]) => {
            const out: Record<string, number> = {};
            for (const r of v.refReturns) {
                const s = readSettlement(r.settlementJson);
                for (const ch of s.charges) {
                    if (ch.chargeKind === BUNDLE_CLAWBACK_CHARGE_KIND && ch.kitGroupId) {
                        const deltaIncl = -(Number(ch.amount) + Number(ch.taxAmount ?? 0));
                        out[ch.kitGroupId] = Math.round(((out[ch.kitGroupId] ?? 0) + deltaIncl) * 100) / 100;
                    }
                }
            }
            return out;
        };

        // Gift card drawn on each sale, net of what has already gone back — the
        // dialog offers "back to card" only when there is something left to return.
        // A refund is recorded against whatever caused it, so both the sale's own
        // spine (a cancel) and its SALE_RETURN spines (a credit note) count.
        // Same rule as `giftCardRefundableForSale`, computed in batch for the list.
        const cardSpineIds = [...uvIds, ...returnUvIds];
        const cardTxns = cardSpineIds.length === 0 ? [] : await prisma.giftCardTxn.findMany({
            where:  { universalVoucherId: { in: cardSpineIds }, type: { in: ["REDEEM", "REFUND"] } },
            select: { universalVoucherId: true, giftCardId: true, type: true, amount: true, giftCard: { select: { code: true } } },
        });
        // Every return spine maps back to the sale it came from.
        const saleSpineByReturnSpine = new Map<number, number>();
        for (const v of vouchers) {
            if (v.universalVoucherId == null) continue;
            for (const r of v.refReturns) {
                if (r.universalVoucherId != null) saleSpineByReturnSpine.set(r.universalVoucherId, v.universalVoucherId);
            }
        }
        const cardBySaleSpine = new Map<number, { giftCardId: number; code: string; drawn: number; refunded: number }>();
        for (const t of cardTxns) {
            if (t.universalVoucherId == null) continue;
            const saleSpine = saleSpineByReturnSpine.get(t.universalVoucherId) ?? t.universalVoucherId;
            const amount = Number(t.amount);
            const entry = cardBySaleSpine.get(saleSpine)
                ?? { giftCardId: t.giftCardId, code: t.giftCard.code, drawn: 0, refunded: 0 };
            // REDEEM is signed (−draw); an edited sale adds one row per change, so net them.
            if (t.type === "REDEEM") { entry.giftCardId = t.giftCardId; entry.code = t.giftCard.code; entry.drawn -= amount; }
            else                     { entry.refunded += amount; }
            cardBySaleSpine.set(saleSpine, entry);
        }
        const giftCardFor = (v: { universalVoucherId: number | null }) => {
            const e = v.universalVoucherId != null ? cardBySaleSpine.get(v.universalVoucherId) : undefined;
            if (!e || e.drawn <= 0) return null;
            const refundable = Math.round((e.drawn - e.refunded) * 100) / 100;
            return refundable > 0.005 ? { id: e.giftCardId, code: e.code, refundable: refundable.toFixed(2) } : null;
        };

        return NextResponse.json(vouchers.map((v) => ({
            id:          v.id,
            number:      v.universalVoucher?.voucherNo ?? "",
            issueDate:   v.universalVoucher?.date,   // 5D-10: date on spine
            status:      "PAID", // legacy field — POS sales are always settled at counter; UI uses it as a "OK to return" sentinel
            totalAmount: v.totalAmount.toString(),
            account:     v.universalVoucher?.partyAccountId != null ? (partyAcctById.get(v.universalVoucher.partyAccountId) ?? null) : null,
            giftCard:    giftCardFor(v),
            bundleSnapshotJson: v.bundleSnapshotJson ?? null,
            priorClawBackByKit: priorClawBackFor(v),
            lines:       linesFor(v).map((l) => ({
                id:            l.id,
                productId:     l.productId,
                description:   l.description ?? "",
                quantity:      l.quantity.toString(),
                returnedQty:   returnedQtyForLine(v, l).toString(),
                unitPrice:     l.rate.toString(),
                taxRate:       l.taxRate?.toString() ?? "0",
                taxAmount:     l.taxAmount?.toString() ?? "0",
                amount:        l.amount.toString(),
                discountAmt:       l.discountAmt?.toString() ?? "0",
                bundleDiscountAmt: l.bundleDiscountAmt?.toString() ?? "0",
                kitGroupId:        l.kitGroupId ?? null,
                bundleId:          l.bundleId ?? null,
                bundleName:        l.bundleName ?? null,
                product:       l.product,
            })),
            returns: v.refReturns.map((r) => ({
                id:          r.id,
                number:      r.universalVoucher?.voucherNo ?? "",
                totalAmount: r.totalAmount.toString(),
            })),
        })));
    } catch (e) {
        return handleApiError(e, "Failed to search invoices");
    }
}
