import { prisma } from "@/shared/lib/prisma/prismaClient";
import { NextResponse } from "next/server";
import { requireAnyPermission, requireAuth, requireModuleAccess } from "@/shared/lib/auth/permissions";
import { PERMISSIONS } from "@/shared/lib/constants/permissions";
import { invProductToAdmin, withShopDraft } from "@/modules/ecommerce/lib/productAdmin";
import { recordStaffMoves, staffName, stagesNow } from "@/modules/ecommerce/lib/shopStaffMoves";
import { shopProductInclude as productInclude, shopProductPatchSchema, updateShopProduct } from "@/modules/ecommerce/lib/updateShopProduct";
import { loadBarcodeBands } from "@/shared/lib/shop/barcodeBands";
import { loadVariantAttrGaps } from "@/modules/ecommerce/lib/applyPublished";
import { loadBundleShopMap } from "@/modules/inventory/lib/bundlesServer";
import { validateRequest } from "@/shared/lib/api";
import { handleApiError } from "@/shared/lib/api";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
    const { response } = await requireAuth();
    if (response) return response;
    const { id } = await ctx.params;
    const pid = parseInt(id, 10);
    if (!Number.isFinite(pid)) return NextResponse.json({ error: "Invalid id" }, { status: 400 });
    try {
        const bands = await loadBarcodeBands();
        const p = await prisma.invProduct.findUnique({ where: { id: pid }, include: productInclude });
        if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
        // Draft info (stage before, Claude's notes) rides only here — the product's own page shows it.
        const [gaps, bundleMap] = await Promise.all([
            loadVariantAttrGaps([pid]),
            loadBundleShopMap(prisma, [pid], bands),
        ]);
        return NextResponse.json({ ...withShopDraft(p, bands, bundleMap.get(pid)), variantAttrGaps: gaps.get(pid) ?? [] });
    } catch (e) {
        return handleApiError(e, "Failed to load product");
    }
}

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
    const mod = await requireModuleAccess("e-commerce");
    if (mod.response) return mod.response;
    const { id } = await ctx.params;
    const pid = parseInt(id, 10);
    if (!Number.isFinite(pid)) return NextResponse.json({ error: "Invalid id" }, { status: 400 });
    const { data, error } = await validateRequest(req, shopProductPatchSchema);
    if (error) return error;
    // Group / brand / collections are inventory masters (group drives inherited GST/HSN) —
    // a separate tick from editing the shop copy: Deep edit (or Inventory products:edit).
    if (data.groupId !== undefined || data.brandId !== undefined || data.collectionIds !== undefined) {
        const gate = await requireAnyPermission(PERMISSIONS.PRODUCTS_EDIT, PERMISSIONS.ECOMMERCE_PRODUCT_DEEP_EDIT);
        if (gate.response) return gate.response;
    }
    // Save / Save as draft / Save as ready / Discard draft — one write path,
    // shared with the phone app's Photos screen (updateShopProduct.ts).
    const before = await stagesNow([pid]);
    const saved = await updateShopProduct(pid, data);
    // A stage change (Save as ready, Publish, Unpublish …) joins the run list (owner, 2026-11-22).
    if (!saved.response) await recordStaffMoves(before, await staffName(mod.user.id));
    return saved.response ?? NextResponse.json(saved.product);
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
    const { response } = await requireModuleAccess("e-commerce");
    if (response) return response;
    const { id } = await ctx.params;
    const pid = parseInt(id, 10);
    if (!Number.isFinite(pid)) return NextResponse.json({ error: "Invalid id" }, { status: 400 });
    try {
        const p = await prisma.invProduct.update({
            where: { id: pid },
            data: { isListedInShop: false, isActive: false },
            include: productInclude,
        });
        return NextResponse.json(invProductToAdmin(p));
    } catch (e) {
        return handleApiError(e, "Failed to deactivate product");
    }
}
