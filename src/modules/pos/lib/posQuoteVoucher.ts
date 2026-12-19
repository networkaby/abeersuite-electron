// Shared creator for POS-side quotations/orders (Order-to-Cash).
//
// Both /api/pos/estimate (POS_ESTIMATE) and /api/pos/order (POS_ORDER) call this.
// These are NON-BINDING records: NO GL post, NO stock movement, NO payment
// tenders, and NO loyalty/coupon redemption (you don't burn points or consume a
// coupon on a quote). They DO carry the tier/manual bill discount (what the
// cashier negotiates with) and snapshot the tag price per line so the customer
// copy can print the tag price (discounts hidden per the org setting). When a
// party is attached they capture a CRM Deal (the "any signal → Deal" funnel).
//
// Server-only (imports the prisma singleton). Reuses the same line/total helpers
// as the office trading-voucher route so the math matches.

import { Prisma } from "@/generated/prisma/client";
import { buildPartyJson } from "@/shared/lib/accountancy/partySnapshot";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { invNextRef, calcLineTotals, calcVoucherTotals } from "@/modules/inventory/lib/stock";
import { resolveEffectiveCostMap } from "@/modules/pricing-strategy/lib/resolveCost";
import { floorExclFromPaise, levelDiscountExcl } from "@/modules/pricing-strategy/lib/priceFloor";
import { loadProtectedProductIds } from "@/modules/retention/lib/protection";
import { engineCreateSpine } from "@/modules/accountancy/lib/transactionEngine";
import { syncVoucherLinks, syncVoucherLink } from "@/modules/accountancy/lib/voucherLinks";
import { getDealsPipeline, findOpenDealForParty } from "@/modules/deals/lib/dealsPipeline";
import { getOrderPipeline, orderEntryStatus } from "@/modules/order/lib/orderPipeline";
import { buildActorSnapshot } from "@/shared/lib/auth/actorSnapshot";
import { buildSettlementJson } from "@/shared/lib/accountancy/settlement";
import { cleanLineNote } from "@/shared/lib/print/lineDescription";
import { resolveServiceCharges, chargesNetTotal, ServiceLineError, type ServiceLineInput } from "@/shared/lib/accountancy/serviceCharges";
import { convertSourceError, ConvertSourceError } from "@/modules/pos/lib/convertSource";
import type { VoucherBundleSnapshotDoc } from "@/modules/inventory/lib/bundles";
import { resolveAndValidateBundleLines } from "@/modules/inventory/lib/bundlesServer";

export type PosQuoteType = "POS_ESTIMATE" | "POS_ORDER";

export type PosQuoteLine = {
    productId: number;
    description?: string;
    /** The cashier's line note — its own column. */
    note?: string | null;
    quantity: number;
    /// Effective (negotiated) unit price in rupees — what the cashier quotes.
    unitPrice: number;
    taxRate?: number;
    /// MRP snapshot (paise) — struck on the customer copy.
    mrpPaise?: number;
    /// Public barcode/tag price snapshot (paise) — what the customer copy prints
    /// when discounts are hidden.
    savedSalePricePaise?: number;
    kitGroupId?: string | null;
    bundleId?: number | null;
    bundleName?: string | null;
    bundleDiscountAmt?: number | null;
    /// The line has a lowest price: the level discount stops at the product's
    /// effective sale price (read here, never from the client), as on the POS
    /// sale. Converted / reopened lines come without it and keep their prices.
    applyFloor?: boolean;
};

export type PosQuoteBody = {
    accountId?: number | null;
    partyName?: string | null;
    partyType?: string | null;   // "customer" | "company"
    partyId?: number | null;     // Person.id (customer) | Company.id (company)
    partyPhone?: string | null;
    notes?: string | null;
    date?: string | null;
    /// Bill-level discount, already computed on the cashier screen. For an ORDER
    /// this is the FULL discount (tier + loyalty + coupon) so the locked total
    /// matches the POS sale it will become; for an ESTIMATE it's the tier discount.
    discountAmt?: number | null;
    discountPct?: number | null;
    /// Shipping + round-off so the saved total matches the cashier screen exactly
    /// (both flow through the same calcVoucherTotals the POS sale uses).
    shippingAmt?: number | null;
    roundOff?: number | null;
    lines: PosQuoteLine[];
    /// Service lines (Settings → Services). A quote is GL-silent, so these are
    /// only RECORDED here — stored in settlementJson and counted in the total —
    /// and become real GL legs when the quote is turned into a sale. `unitPrice`
    /// is GST-exclusive, like every other line on the way in.
    services?: ServiceLineInput[];
    /// ⇄ convert from the till: the estimate this order was made from. Stored as
    /// refVoucherId so the estimate shows "Converted". Orders only.
    refVoucherId?: number | null;
    bundleSnapshotJson?: VoucherBundleSnapshotDoc | null;
};

const LABEL: Record<PosQuoteType, string> = {
    POS_ESTIMATE: "POS Estimate",
    POS_ORDER: "POS Order",
};

export async function createPosQuoteVoucher(opts: {
    type: PosQuoteType;
    branchId: string;
    userId: number;
    body: PosQuoteBody;
    /** "Today" when the body carries no date — the caller's
     *  `requestBusinessDate(req)`, so a quote saved at 01:00 gets the shop's day. */
    today: Date;
}): Promise<{ voucherId: number; universalVoucherId: number; reference: string; dealId: number | null }> {
    const { type, branchId, userId, body, today } = opts;
    const lines = Array.isArray(body.lines) ? body.lines : [];
    const services = Array.isArray(body.services) ? body.services : [];
    // A quote of services alone is a real quote — "₹300 to install your camera"
    // needs no product on it — so the line requirement is satisfied by either.
    if (lines.length === 0 && services.length === 0) throw new Error("At least one line item required");
    for (const l of lines) {
        if (!l.productId || !(l.quantity > 0)) throw new Error("Each line needs a product and quantity > 0");
    }
    for (const s of services) {
        if (!s.serviceId || !(s.quantity > 0)) throw new Error("Each service line needs a service and quantity > 0");
    }
    // Only an order converts from a quote, and only from a not-yet-converted estimate.
    const refVoucherId = type === "POS_ORDER" && body.refVoucherId ? Number(body.refVoucherId) : null;
    if (refVoucherId) {
        const convertErr = await convertSourceError(prisma, refVoucherId, ["POS_ESTIMATE"]);
        if (convertErr) throw new ConvertSourceError(convertErr);
    }
    // Ledger + GST re-resolved from the catalogue, never taken from the screen.
    const resolvedServices = await resolveServiceCharges(prisma, services);
    if (!resolvedServices.ok) throw new ServiceLineError(resolvedServices.error);
    const serviceCharges = resolvedServices.charges;

    // Spend-tier discount = discount% × COST (incl. tax), applied per line BEFORE tax
    // — same basis + mechanism as the POS sale, so a quote's numbers match the sale it
    // becomes. Server resolves each line's GST-exclusive cost by the product's
    // effective method; discount = discount% × costExcl × qty, clamped to the line
    // gross and, on a floored line, to its lowest price (priceFloor.ts). No cost basis → no discount on that line.
    const discountPct = body.discountPct != null ? Number(body.discountPct) : 0;
    const bundleRes = await resolveAndValidateBundleLines(prisma, lines, body.bundleSnapshotJson);
    const costPaiseById = await resolveEffectiveCostMap(bundleRes.lines.map((l) => l.productId));
    const costExclById = new Map<number, number | null>(
        [...costPaiseById].map(([id, paise]) => [id, paise == null ? null : paise / 100]),
    );
    // Discount-protection blacklist — protected lines get no spend-tier discount
    // on a quote/order either (they still carry the negotiated unit price).
    const protectedProductIds = await loadProtectedProductIds(prisma);

    const floorIds = [...new Set(lines.filter((l) => l.applyFloor).map((l) => l.productId))];
    const floorPaiseById = new Map(floorIds.length === 0 ? [] : (await prisma.invProduct.findMany({
        where: { id: { in: floorIds } }, select: { id: true, effectiveSalePricePaise: true },
    })).map((p) => [p.id, p.effectiveSalePricePaise]));

    const computedLines = bundleRes.lines.map((l) => {
        const rate = Number(l.unitPrice) || 0;
        const bundleDisc = l.bundleDiscountAmt ?? 0;
        const tierDisc = protectedProductIds.has(l.productId) ? 0 : levelDiscountExcl({
            qty: l.quantity,
            unitPrice: rate,
            bundleDisc,
            costExcl: costExclById.get(l.productId) ?? null,
            pct: discountPct,
            floorExcl: l.applyFloor ? floorExclFromPaise(floorPaiseById.get(l.productId), l.taxRate ?? 0) : null,
        });
        const { discountAmt, taxAmount, amount } = calcLineTotals({
            quantity: l.quantity,
            rate,
            discountPct: 0,
            discountAmt: bundleDisc + tierDisc,
            taxRate: l.taxRate ?? 0,
        });
        // grossAmount = the same line after bundle discount with no tier discount — for inclusive tier effect.
        const grossAmount = calcLineTotals({ quantity: l.quantity, rate, discountPct: 0, discountAmt: bundleDisc, taxRate: l.taxRate ?? 0 }).amount;
        return { ...l, rate, discountAmt, bundleDiscountAmt: bundleDisc, taxAmount, amount, grossAmount };
    });

    // Inclusive rupee effect of the per-line tier discount (gross incl − net incl).
    const tierInclusive = computedLines.reduce((s, l) => s + (l.grossAmount - l.amount), 0);
    // ORDER bodies carry the FULL discount (tier + loyalty + coupon); the tier part is
    // now on the lines, so only the remainder (loyalty + coupon) rides voucher-level.
    // ESTIMATE bodies carry the tier alone → remainder ≈ 0. Legacy callers that sent
    // only a % (no discountAmt) → tier only → remainder 0.
    const requestedDiscount = body.discountAmt != null && Number(body.discountAmt) > 0
        ? Number(body.discountAmt)
        : tierInclusive;
    const overallDiscount = Math.max(0, requestedDiscount - tierInclusive);
    const shippingAmt = Number(body.shippingAmt) || 0;
    const roundOff = Number(body.roundOff) || 0;
    // Services ride chargesNet at GROSS (net + their own GST), exactly as they do
    // on the POS sale, so the quote's total is the bill the customer will pay.
    const serviceGross = chargesNetTotal(serviceCharges);
    const netTotals = calcVoucherTotals(computedLines, shippingAmt, overallDiscount, roundOff, serviceGross);
    // Stored-field convention (matches /api/pos/sale): subtotal is GROSS of the
    // per-line pre-tax tier discount (excluding bundleDiscountAmt which nets out of lines/sales).
    const tierPretax   = computedLines.reduce((s, l) => s + Math.max(0, l.discountAmt - (l.bundleDiscountAmt ?? 0)), 0);
    const subtotal     = netTotals.subtotal + tierPretax;
    const storedDiscount = tierPretax + overallDiscount;
    const { taxAmount, totalAmount } = netTotals;

    const personId = body.partyType === "customer" && body.partyId ? body.partyId : null;
    const companyId = body.partyType === "company" && body.partyId ? body.partyId : null;
    const hasParty = personId != null || companyId != null;

    const pipeline = hasParty ? await getDealsPipeline(prisma) : null;
    if (hasParty && !pipeline) throw new Error("Deals pipeline not configured");
    const entry = pipeline?.statuses.find((s) => s.isEntryPoint) ?? pipeline?.statuses[0] ?? null;
    const actor = hasParty ? await buildActorSnapshot(userId) : null;

    // POS_ORDER rides the unified Orders pipeline (P7) so it shows on the Orders
    // board; POS_ESTIMATE does not (a quote isn't an order).
    const orderPipeline = type === "POS_ORDER" ? await getOrderPipeline(prisma) : null;
    if (type === "POS_ORDER" && !orderPipeline) throw new Error("Orders pipeline not configured");
    const orderStatusId = orderEntryStatus(orderPipeline);

    const description = `${LABEL[type]}${body.partyName ? ` — ${body.partyName}` : ""}`;
    const firstName = lines[0]?.description?.trim();

    return prisma.$transaction(async (tx) => {
        // POS_ESTIMATE / POS_ORDER ride the legacy prefix scheme and carry no
        // counter (a quote can be saved with no shift open). Was passing `userId`
        // into the counter slot; see CreateGlVoucherSpec.
        const reference = await invNextRef(tx, type);
        // Phase 5 5.0c/5C: spine FIRST (the document anchor) so the goods lines hang
        // off it. These quotes are "issued" the moment they're saved (no GL, no
        // stock) → spine POSTED with no GL lines, gate-neutral.
        const spineId = await engineCreateSpine(tx, {
            type,
            date:           body.date ? new Date(body.date) : today,
            description,
            voucherNo:    reference,
            partyAccountId: body.accountId ?? null,
            branchId,   // 5D-12: branch primary on the spine
            userId,
        });
        await tx.universalVoucher.updateMany({
            where: { id: spineId },
            data:  { status: "POSTED", postedAt: new Date(), sourceCreatedAt: new Date() },
        });
        const voucher = await tx.voucherDetail.create({
            data: {
                // 5D-11/5D-12: type + branch live on the spine (engineCreateSpine set them).
                // 5D-8: status "issued"/POSTED set on the spine above (no GL lines → gate-neutral).
                // 5D-5: postedAt + 5D-6 reference (voucherNo) live on the spine.
                universalVoucherId: spineId,
                refVoucherId,
                // 5D-5/5D-10: description + 5D-4 party + date live on the spine (engineCreateSpine set it).
                partyJson: buildPartyJson({ name: body.partyName, phone: body.partyPhone }) ?? Prisma.DbNull,
                partyType: body.partyType || null,
                partyId: body.partyId || null,
                deliveryMode: "COUNTER",
                // 5A-3: orderPipelineId/orderStatusId dropped — live on VoucherLink (syncVoucherLinks below).
                discountPct: body.discountPct != null ? Number(body.discountPct) : null,
                discountAmt: storedDiscount > 0 ? storedDiscount : null,
                shippingAmt,
                roundOff,
                subtotal,
                taxAmount,
                totalAmount,
                // Service rows live in settlementJson's charges section — the
                // same place the office voucher and the POS sale keep them, so
                // one reader re-renders them wherever the quote is opened.
                settlementJson: serviceCharges.length > 0
                    ? (buildSettlementJson([], serviceCharges) as Prisma.InputJsonValue)
                    : Prisma.DbNull,
                bundleSnapshotJson: bundleRes.snapshotDoc
                    ? (bundleRes.snapshotDoc as unknown as Prisma.InputJsonValue)
                    : Prisma.DbNull,
                // 5D-2: creator lives on the spine.
            },
            select: { id: true },
        });
        // Phase 5 5C: goods lines hang off the spine. A services-only quote has
        // no goods all — skip rather than send an empty insert.
        if (computedLines.length > 0) await tx.voucherInventoryLine.createMany({
            data: computedLines.map((l) => ({
                universalVoucherId: spineId,
                productId: l.productId,
                description: l.description || null,
                note: cleanLineNote(l.note),
                quantity: l.quantity,
                rate: l.rate,
                mrpPaise: l.mrpPaise ?? null,
                savedSalePricePaise: l.savedSalePricePaise ?? null,
                discountPct,
                discountAmt: l.discountAmt,
                bundleDiscountAmt: l.bundleDiscountAmt ?? 0,
                kitGroupId: l.kitGroupId ?? null,
                bundleId: l.bundleId ?? null,
                bundleName: l.bundleName ?? null,
                taxRate: l.taxRate ?? 0,
                taxAmount: l.taxAmount,
                amount: l.amount,
            })),
        });
        // Phase 5 5A: dual-write the order-pipeline link (POS_ORDER rides the board).
        // `fresh` — spine created just above, so a null link has nothing to clear.
        await syncVoucherLinks(tx, spineId, { orderPipelineId: orderPipeline?.id ?? null, orderStatusId }, { fresh: true });

        let dealId: number | null = null;
        if (hasParty && entry && actor) {
            const open = await findOpenDealForParty(tx, { personId, companyId });
            if (open) {
                dealId = open.id;
            } else {
                const deal = await tx.ticket.create({
                    data: {
                        pipelineId: pipeline!.id,
                        status: entry.id,
                        title: `${LABEL[type]} — ${body.partyName || "Customer"}${firstName ? ` (${firstName})` : ""}`,
                        createdBy: actor as Prisma.InputJsonValue,
                        deal: {
                            create: {
                                contactName: body.partyName || null,
                                phone: body.partyPhone || null,
                                personId,
                                companyId,
                                valuePaise: Math.round(totalAmount * 100),
                                source: LABEL[type],
                            },
                        },
                    },
                    select: { id: true },
                });
                dealId = deal.id;
            }
            await tx.ticketLog.create({
                data: {
                    ticketId: dealId,
                    author: actor as Prisma.InputJsonValue,
                    kind: "SYSTEM",
                    note: `${LABEL[type]} ${reference} created (₹${totalAmount.toFixed(2)})${body.notes ? ` — ${body.notes}` : ""}`,
                },
            });
            await syncVoucherLink(tx, spineId, "DEAL", dealId);
        }

        // `universalVoucherId` is the spine — what an advance Receipt links to.
        return { voucherId: voucher.id, universalVoucherId: spineId, reference, dealId };
    }, { timeout: 30_000, maxWait: 10_000 });
}
