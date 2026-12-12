import { prisma } from "@/shared/lib/prisma/prismaClient";
import { systemBranchId } from "@/shared/lib/org/systemBranch";
import { Prisma, type InvVoucherType } from "@/generated/prisma/client";
import { NextResponse } from "next/server";
import { requireAuth, userCanActOnVoucher } from "@/shared/lib/auth/permissions";
import { handleApiError } from "@/shared/lib/api";
import { requestBusinessDate } from "@/shared/lib/api/requestBusinessDate";
import { engineCreateSpine } from "@/modules/accountancy/lib/transactionEngine";
import { formatUvNo } from "@/shared/lib/accountancy/uvNo";
import { stampWarrantyTerms } from "@/modules/inventory/lib/warrantyStamp";
import { readSettlement, buildSettlementJson } from "@/shared/lib/accountancy/settlement";

// POST /api/inventory/vouchers/[id]/duplicate
//
// Clones a voucher (header + lines + its service and "+ Add Account" rows) as a fresh DRAFT with a sequential
// invoice number from `invNextRef`. Lines copy product/qty/rate/discount/tax
// as-is so the user can re-post immediately or tweak first. Stock + GL are
// NOT moved — DRAFT vouchers don't post; the user must save/post in the
// edit page to make it real.
//
// Cancelled / soft-deleted sources are allowed (a "make a corrected copy"
// flow is normal). Hard-deleted sources 404 because the row is gone.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
    const { response, user } = await requireAuth();
    if (response) return response;

    const { id: idStr } = await params;
    const id = Number(idStr);
    if (!Number.isFinite(id)) {
        return NextResponse.json({ error: "Invalid id" }, { status: 400 });
    }

    try {
        const source = await prisma.voucherDetail.findUnique({
            where: { id },
            include: { universalVoucher: { select: { partyAccountId: true, description: true, type: true, branchId: true } } },   // 5D-4 party + 5D-5 description + 5D-11 type + 5D-12 branch on spine
        });
        if (!source) return NextResponse.json({ error: "Not found" }, { status: 404 });
        // A copy is a new voucher of the same kind — it needs that kind's Create
        // tick, the same gate the create route applies.
        if (!userCanActOnVoucher(user, source.universalVoucher?.type ?? "", "create")) {
            return NextResponse.json({ error: "You do not have permission to create this voucher kind." }, { status: 403 });
        }
        // Phase 5 5C: source goods lines hang off the source's spine.
        const sourceLines = await prisma.voucherInventoryLine.findMany({
            where: { universalVoucherId: source.universalVoucherId ?? -1 },
        });

        const created = await prisma.$transaction(async (tx) => {
            const srcType = source.universalVoucher!.type as InvVoucherType;   // 5D-11: type on the spine
            const today = requestBusinessDate(req);

            // Phase 5 5.0c/5C: spine FIRST (the document anchor) — the duplicate is
            // a fresh DRAFT; POST attaches its GL lines + flips it.
            const spineId = await engineCreateSpine(tx, {
                type:           srcType,
                date:           today,
                description:    source.universalVoucher?.description ?? srcType,
                // A duplicate is a fresh DRAFT, so it takes no number until it is
                // posted — duplicating a bill to look at it no longer burns one.
                voucherNo:    null,
                partyAccountId: source.universalVoucher?.partyAccountId ?? null,
                // The original's branch, or Head Office when it is one of the
                // pre-2026-09-17 rows that never got one. A duplicate must not
                // inherit a blank.
                branchId:       source.universalVoucher!.branchId ?? await systemBranchId(tx),   // 5D-12
                userId:         user!.id,
            });
            const voucher = await tx.voucherDetail.create({
                data: {
                    // 5D-11/5D-12: type + branch live on the spine (engineCreateSpine set them).
                    // 5D-6: reference (voucherNo) lives on the spine.
                    universalVoucherId: spineId,
                    // 5D-5/5D-8/5D-10: description + status (spine defaults DRAFT) + date live on the spine.
                    // 5D-4: party ledger lives on the spine (set above).
                    partyJson:        source.partyJson ?? Prisma.DbNull,
                    partyType:        source.partyType,
                    partyId:          source.partyId,
                    creditPeriodDays: source.creditPeriodDays,
                    placeOfSupply:    source.placeOfSupply,
                    discountPct:      source.discountPct,
                    discountAmt:      source.discountAmt,
                    shippingAmt:      source.shippingAmt,
                    shippingTaxAmt:   source.shippingTaxAmt,
                    roundOff:         source.roundOff,
                    roundOffOn:       source.roundOffOn,
                    subtotal:         source.subtotal,
                    taxAmount:        source.taxAmount,
                    totalAmount:      source.totalAmount,
                    showPrices:       source.showPrices,
                    // Service rows and "+ Add Account" rows (with their GST)
                    // carry over; they used to be dropped while the copied
                    // total still counted them. Not the payments — a copy is
                    // paid afresh — and not the rows the system adds itself
                    // (loyalty, coupon, bundle claw-back), which belong to the
                    // source bill.
                    settlementJson:   buildSettlementJson(
                        [],
                        readSettlement(source.settlementJson).charges.filter((c) => !c.chargeKind),
                    ),
                    // refNumber / refDate / refVoucherId intentionally null —
                    // a duplicate of a SALE is not a SALE_RETURN.
                    // 5D-2: creator lives on the spine.
                },
                select: { id: true, universalVoucher: { select: { voucherNo: true, type: true } } },   // 5D-6 + 5D-11 type
            });
            // Phase 5 5C: goods lines hang off the new spine.
            // A duplicate is a new bill: today's warranty terms, not the source's.
            await tx.voucherInventoryLine.createMany({
                data: await stampWarrantyTerms(tx, voucher.universalVoucher?.type, sourceLines.map((l) => ({
                    universalVoucherId: spineId,
                    productId:   l.productId,
                    description: l.description,
                    note: l.note,
                    quantity:    l.quantity,
                    freeQty:     l.freeQty,
                    rate:        l.rate,
                    discountPct: l.discountPct,
                    discountAmt: l.discountAmt,
                    taxRate:     l.taxRate,
                    taxAmount:   l.taxAmount,
                    amount:      l.amount,
                }))),
            });
            return { id: voucher.id, type: voucher.universalVoucher?.type, reference: voucher.universalVoucher?.voucherNo ?? formatUvNo(spineId) };
        });

        return NextResponse.json(created);
    } catch (e) {
        return handleApiError(e, "Failed to duplicate voucher");
    }
}
