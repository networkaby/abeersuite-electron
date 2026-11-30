import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { requireAuth, requireModuleAccess } from "@/shared/lib/auth/permissions";
import { handleApiError, parseIdParam, validateRequest } from "@/shared/lib/api";
import { bundleUpdateSchema } from "@/shared/lib/schemas/bundleSchemas";
import { STOREFRONT_PRODUCTS_TAG } from "@/shared/lib/shop/storefrontProducts";
import {
    assertEligibleBundleHostProduct,
    assertValidBundleLines,
    BUNDLE_WITH_LINES_INCLUDE,
    BundleGuardError,
    bundleLineCreateData,
    toBundleResponse,
    VIRTUAL_BUNDLE_PRODUCT_DATA,
} from "@/modules/inventory/lib/bundlesServer";

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Params) {
    const { response } = await requireAuth();
    if (response) return response;

    try {
        const { id, error } = await parseIdParam(params);
        if (error) return error;

        const row = await prisma.invBundle.findUnique({ where: { id }, include: BUNDLE_WITH_LINES_INCLUDE });
        if (!row) return NextResponse.json({ error: "Bundle not found" }, { status: 404 });
        return NextResponse.json(await toBundleResponse(prisma, row));
    } catch (e) {
        return handleApiError(e, "Failed to load bundle");
    }
}

export async function PATCH(req: Request, { params }: Params) {
    const { response } = await requireModuleAccess("pricing-strategy");
    if (response) return response;

    try {
        const { id, error: idError } = await parseIdParam(params);
        if (idError) return idError;

        const { data, error } = await validateRequest(req, bundleUpdateSchema);
        if (error) return error;

        const updated = await prisma.$transaction(async (tx) => {
            const existing = await tx.invBundle.findUnique({
                where: { id },
                include: { lines: { select: { productId: true } } },
            });
            if (!existing) {
                throw new BundleGuardError("Bundle not found", 404);
            }

            const nextProductId = data.productId ?? existing.productId;
            if (nextProductId !== existing.productId) {
                await assertEligibleBundleHostProduct(tx, nextProductId, id);
            }
            const candidateLines = data.lines ?? existing.lines;
            await assertValidBundleLines(tx, nextProductId, candidateLines);

            // Keep bundle product stock cleared as null (virtual product).
            await tx.invProduct.update({
                where: { id: nextProductId },
                data: VIRTUAL_BUNDLE_PRODUCT_DATA,
            });

            if (data.lines) {
                await tx.invBundleLine.deleteMany({ where: { bundleId: id } });
            }

            const row = await tx.invBundle.update({
                where: { id },
                data: {
                    ...(data.productId !== undefined ? { productId: data.productId } : {}),
                    ...(data.discountType !== undefined ? { discountType: data.discountType } : {}),
                    ...(data.discountValue !== undefined ? { discountValue: data.discountValue } : {}),
                    ...(data.minKeepPercent !== undefined ? { minKeepPercent: data.minKeepPercent } : {}),
                    ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
                    ...(data.notes !== undefined ? { notes: data.notes } : {}),
                    ...(data.lines ? { lines: { create: bundleLineCreateData(data.lines) } } : {}),
                },
                include: BUNDLE_WITH_LINES_INCLUDE,
            });
            return toBundleResponse(tx, row);
        });

        revalidateTag(STOREFRONT_PRODUCTS_TAG, { expire: 0 });
        return NextResponse.json(updated);
    } catch (e) {
        return handleApiError(e, "Failed to update bundle");
    }
}

export async function DELETE(_req: Request, { params }: Params) {
    const { response } = await requireModuleAccess("pricing-strategy");
    if (response) return response;

    try {
        const { id, error } = await parseIdParam(params);
        if (error) return error;

        const existing = await prisma.invBundle.findUnique({
            where: { id },
            select: { id: true, productId: true },
        });
        if (!existing) {
            return NextResponse.json({ error: "Bundle not found" }, { status: 404 });
        }

        const [usedVoucherLines, openOrderLines] = await Promise.all([
            prisma.voucherInventoryLine.count({ where: { bundleId: id } }),
            prisma.ticketOrderLine.count({
                where: {
                    productId: existing.productId,
                    order: { legacyStatus: { notIn: ["REFUNDED", "CANCELLED", "DELIVERED"] } },
                },
            }),
        ]);
        if (usedVoucherLines > 0 || openOrderLines > 0) {
            return NextResponse.json(
                { error: "Cannot delete a bundle that has been billed or sits on an open order. Switch Active off instead." },
                { status: 400 },
            );
        }

        await prisma.invBundle.delete({ where: { id } });
        revalidateTag(STOREFRONT_PRODUCTS_TAG, { expire: 0 });
        return NextResponse.json({ ok: true });
    } catch (e) {
        return handleApiError(e, "Failed to delete bundle");
    }
}
