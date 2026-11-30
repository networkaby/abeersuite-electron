import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { requireAuth, requireModuleAccess } from "@/shared/lib/auth/permissions";
import { handleApiError, validateRequest } from "@/shared/lib/api";
import { bundleCreateSchema } from "@/shared/lib/schemas/bundleSchemas";
import { STOREFRONT_PRODUCTS_TAG } from "@/shared/lib/shop/storefrontProducts";
import { computeBundlePricing } from "@/modules/inventory/lib/bundles";
import {
    assertEligibleBundleHostProduct,
    assertValidBundleLines,
    BUNDLE_WITH_LINES_INCLUDE,
    bundleLineCreateData,
    loadBundleDefinitionsByProductId,
    toBundleResponse,
    VIRTUAL_BUNDLE_PRODUCT_DATA,
} from "@/modules/inventory/lib/bundlesServer";

export async function GET(req: Request) {
    const { response } = await requireAuth();
    if (response) return response;

    try {
        const { searchParams } = new URL(req.url);
        const productIdParam = searchParams.get("productId");
        const activeOnly = searchParams.get("activeOnly") === "1";
        const productId = productIdParam ? Number(productIdParam) : undefined;

        const map = await loadBundleDefinitionsByProductId(prisma, {
            activeOnly,
            ...(productId && Number.isFinite(productId) ? { productIds: [productId] } : {}),
        });

        const bundles = Array.from(map.values())
            .sort((a, b) => a.productName.localeCompare(b.productName))
            .map((dto) => ({
                ...dto,
                summary: computeBundlePricing(dto),
            }));

        return NextResponse.json({ bundles });
    } catch (e) {
        return handleApiError(e, "Failed to load bundles");
    }
}

export async function POST(req: Request) {
    const { response } = await requireModuleAccess("pricing-strategy");
    if (response) return response;

    try {
        const { data, error } = await validateRequest(req, bundleCreateSchema);
        if (error) return error;

        const created = await prisma.$transaction(async (tx) => {
            await assertEligibleBundleHostProduct(tx, data.productId);
            await assertValidBundleLines(tx, data.productId, data.lines);

            // Virtual bundle products never hold physical stock or opening balance.
            await tx.invProduct.update({
                where: { id: data.productId },
                data: VIRTUAL_BUNDLE_PRODUCT_DATA,
            });

            const row = await tx.invBundle.create({
                data: {
                    productId: data.productId,
                    discountType: data.discountType,
                    discountValue: data.discountValue,
                    minKeepPercent: data.minKeepPercent,
                    isActive: data.isActive,
                    notes: data.notes,
                    lines: { create: bundleLineCreateData(data.lines) },
                },
                include: BUNDLE_WITH_LINES_INCLUDE,
            });
            return toBundleResponse(tx, row);
        });

        revalidateTag(STOREFRONT_PRODUCTS_TAG, { expire: 0 });
        return NextResponse.json(created, { status: 201 });
    } catch (e) {
        return handleApiError(e, "Failed to create bundle");
    }
}
