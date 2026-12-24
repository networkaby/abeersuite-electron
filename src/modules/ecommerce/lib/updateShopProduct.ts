import { NextResponse } from "next/server";
import { shopSlugClash } from "@/shared/lib/shop/shopSlug";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { regenerateProductNamesSafe, touchesName } from "@/modules/inventory/lib/regenerateNames";
import { prisma, prismaWhereSaved } from "@/shared/lib/prisma/prismaClient";
import { handleApiError, prismaUniqueError } from "@/shared/lib/api";
import { loadBarcodeBands } from "@/shared/lib/shop/barcodeBands";
import { loadShopPublishRules } from "@/shared/lib/shop/publishRules";
import { invProductToAdmin, prepHistory, draftOf, type ShopProductAdmin } from "@/modules/ecommerce/lib/productAdmin";
import { stageMoveData } from "@/modules/ecommerce/lib/shopMoves";
import { NOT_HIDDEN } from "@/modules/ecommerce/lib/shopStageMoves";
import { nextShopStatus, resolveShopListing, SHOP_STATUSES } from "@/modules/ecommerce/lib/shopListing";
import type { ShopStatus } from "@/generated/prisma/enums";
import { loadVariantAttrGaps } from "@/modules/ecommerce/lib/applyPublished";
import { BOX_TYPE_KEYS, PHOTO_KIND_KEYS, mustPhotoGaps, readPhotoChecklist } from "@/modules/ecommerce/lib/photoChecklist";
import { productGalleryUrls } from "@/shared/lib/shop/productPublic";
import { mergeGallery } from "@/modules/ecommerce/lib/mergeGallery";
import { MEDIA_TX, syncShopMedia } from "@/modules/ecommerce/lib/productMedia";
import { collectionsExist, setProductCollections, syncMainCollections } from "@/modules/inventory/lib/productCollections";
import { assertProductsNotBundles, loadBundleShopMap } from "@/modules/inventory/lib/bundlesServer";

export const shopProductPatchSchema = z.object({
    // inventory fields
    sku: z.string().trim().min(1).max(64).optional(),
    name: z.string().trim().min(1).max(500).optional(),
    unitId: z.coerce.number().int().positive().optional(),
    categoryId: z.number().int().positive().nullish(),
    /** Every collection, main first — wins over categoryId (productCollections.ts). */
    collectionIds: z.array(z.number().int().positive()).max(50).optional(),
    groupId: z.number().int().positive().nullish(),
    brandId: z.number().int().positive().nullish(),
    warrantyTermId: z.number().int().positive().nullish(),
    // ecommerce fields
    slug: z.string().trim().min(1).optional().nullable(),
    shopSubheading: z.string().trim().optional().nullable(),
    shopDescription: z.string().trim().optional().nullable(),
    shopCategory: z.string().trim().min(1).optional().nullable(),
    pricePaise: z.coerce.number().int().positive().optional().nullable(),
    mrpPaise: z.coerce.number().int().positive().optional().nullable(),
    shopBadge: z.string().trim().optional().nullable(),
    imageUrl: z.string().url().optional().nullable().or(z.literal("")),
    galleryUrls: z.array(z.string().url()).optional(),
    // The saved list the editor started from. When sent, galleryUrls is merged
    // onto the gallery as saved now (mergeGallery.ts), so a photo added elsewhere
    // meanwhile — the phone app — is never dropped.
    galleryBase: z.array(z.string().url()).optional(),
    specs: z.record(z.string(), z.string()).optional(),
    // Photo checklist under Product image (photoChecklist.ts); null clears it.
    photoChecklist: z.object({
        items: z.array(z.object({ kind: z.enum(PHOTO_KIND_KEYS as [string, ...string[]]), done: z.boolean(), must: z.boolean().default(false), waived: z.boolean().optional(), passed: z.boolean().optional() })).max(PHOTO_KIND_KEYS.length),
        enough: z.boolean(),
        at: z.string().max(40),
        remove: z.array(z.object({ url: z.string().url(), why: z.enum(["duplicate", "irrelevant", "quality"]), note: z.string().max(200) })).max(30).default([]),
        keep: z.array(z.string().url()).max(60).optional(),
        box: z.enum(BOX_TYPE_KEYS as [string, ...string[]]).optional(),
        shape: z.string().max(120).optional(),
        mainClean: z.boolean().optional(),
        mainWaived: z.boolean().optional(),
    }).nullable().optional(),
    stock: z.coerce.number().int().min(0).optional().nullable(),
    lowStockThreshold: z.coerce.number().int().min(0).optional(),
    weightGrams: z.coerce.number().int().min(0).max(1_000_000).optional().nullable(),
    lengthCm: z.coerce.number().int().min(0).max(1000).optional().nullable(),
    breadthCm: z.coerce.number().int().min(0).max(1000).optional().nullable(),
    heightCm: z.coerce.number().int().min(0).max(1000).optional().nullable(),
    /** Old switch (a tab opened before stages) — on = publish, off = Unpublish (→ Ready). */
    isListedInShop: z.boolean().optional(),
    /** Mark ready / Publish / Unpublish (Unpublish sends READY). Left out, the stage stays. */
    shopStatus: z.enum(SHOP_STATUSES).optional(),
    /**
     * Save the fields AND move: "save" → DRAFT (off the shop, remembers the stage
     * it came from), "ready" → READY — the same write as the stage buttons
     * (shopMoves.ts). Left out, the stage stays. Staff move with the buttons;
     * the agents and the old-drafts move use this.
     */
    draft: z.enum(["save", "ready"]).optional(),
    allowBackorder: z.boolean().optional(),
    isActive: z.boolean().optional(),
});
export type ShopProductPatch = z.infer<typeof shopProductPatchSchema>;

export const shopProductInclude = {
    category: { select: { name: true } },
    brand: { select: { name: true } },
    group: { select: { name: true } },
    collections: { select: { categoryId: true, category: { select: { name: true } } }, orderBy: { sortOrder: "asc" } },
    // The product page shows the barcode under the name (staff scan it from the phone app).
    codes: { select: { kind: true, value: true } },
    threeD: { select: { status: true } },
} as const;

/**
 * The one write path for a product's shop fields — the office product page
 * (`PATCH /api/ecommerce/products/[id]`) and the phone app's Photos screen
 * (`/api/mobile/photos/product/[id]`) both save through here, so the listing and
 * slug rules can never differ between them.
 *
 * Merges the request over the saved row, moves the shop stage (`nextShopStatus`,
 * plus the `draft` actions above), re-decides `isListedInShop`
 * + `slug` (`resolveShopListing`: live = PUBLISHED and the rules met, else
 * Pending), and writes. Returns the admin row, or the response to send instead
 * (404, 409 duplicate).
 */
export async function updateShopProduct(
    pid: number,
    b: ShopProductPatch,
): Promise<{ product: ShopProductAdmin; response?: undefined } | { response: NextResponse }> {
    try {
        // Read where the save lands: a replica-reading counter would merge onto an old gallery.
        const existing = await prismaWhereSaved().invProduct.findUnique({
            where: { id: pid },
            select: {
                name: true, sku: true, imageUrl: true, galleryJson: true,
                shopDescription: true, shopCategory: true, stock: true, savedSalePricePaise: true, barcodeManualPaise: true,
                mrpPaise: true, effectiveSalePricePaise: true, slug: true,
                groupId: true, brandId: true, allowBackorder: true, weightGrams: true, photoChecklistJson: true, shopStatus: true, shopDraftJson: true, shopAttention: true, shopDraftAt: true, shopAttentionAt: true,
                shopHiddenAt: true, shopHiddenBy: true, shopHiddenReason: true,
            },
        });
        if (!existing) return { response: NextResponse.json({ error: "Not found" }, { status: 404 }) };
        if (b.collectionIds && !(await collectionsExist(b.collectionIds))) {
            return { response: NextResponse.json({ error: "Collection not found" }, { status: 400 }) };
        }

        if (b.galleryUrls !== undefined && b.galleryBase !== undefined) {
            const merged = mergeGallery(b.galleryBase, b.galleryUrls, productGalleryUrls(existing.galleryJson, existing.imageUrl));
            b = { ...b, galleryUrls: merged, imageUrl: merged[0] ?? null };
        }

        // An empty list CLEARS the column. It used to mean "leave it", so the last
        // photo (or the last spec) could not be removed: the row kept it and the
        // next load showed it again.
        const galleryJson =
            b.galleryUrls !== undefined
                ? b.galleryUrls.length > 0 ? b.galleryUrls : Prisma.DbNull
                : undefined;
        const specsJson =
            b.specs !== undefined
                ? Object.keys(b.specs).length > 0 ? b.specs : Prisma.DbNull
                : undefined;

        const data: Record<string, unknown> = {};
        if (b.sku !== undefined) data.sku = b.sku.trim().toUpperCase();
        if (b.name !== undefined) data.name = b.name;
        if (b.unitId !== undefined) data.unitId = b.unitId;
        if (b.categoryId !== undefined) data.categoryId = b.categoryId;
        if (b.groupId !== undefined) data.groupId = b.groupId;
        if (b.brandId !== undefined) data.brandId = b.brandId;
        if (b.warrantyTermId !== undefined) data.warrantyTermId = b.warrantyTermId;
        if (b.shopSubheading !== undefined) data.shopSubheading = b.shopSubheading;
        if (b.shopDescription !== undefined) data.shopDescription = b.shopDescription;
        if (b.shopCategory !== undefined) data.shopCategory = b.shopCategory;
        // Boundary: ecommerce admin sends `pricePaise`; map to the renamed column.
        if (b.pricePaise !== undefined) data.effectiveSalePricePaise = b.pricePaise;
        if (b.mrpPaise !== undefined) data.mrpPaise = b.mrpPaise;
        if (b.shopBadge !== undefined) data.shopBadge = b.shopBadge;
        if (b.imageUrl !== undefined) data.imageUrl = b.imageUrl && b.imageUrl !== "" ? b.imageUrl : null;
        if (galleryJson !== undefined) data.galleryJson = galleryJson;
        if (specsJson !== undefined) data.specsJson = specsJson;
        if (b.photoChecklist !== undefined) data.photoChecklistJson = b.photoChecklist ?? Prisma.DbNull;
        if (b.stock !== undefined) {
            if (b.stock !== null) await assertProductsNotBundles(prismaWhereSaved(), [pid], "direct stock update");
            data.stock = b.stock;
        }
        if (b.lowStockThreshold !== undefined) data.lowStockThreshold = b.lowStockThreshold;
        if (b.weightGrams !== undefined) data.weightGrams = b.weightGrams;
        if (b.lengthCm !== undefined) data.lengthCm = b.lengthCm;
        if (b.breadthCm !== undefined) data.breadthCm = b.breadthCm;
        if (b.heightCm !== undefined) data.heightCm = b.heightCm;
        if (b.allowBackorder !== undefined) data.allowBackorder = b.allowBackorder;
        if (b.isActive !== undefined) data.isActive = b.isActive;
        // Draft / Ready alongside a field save (the agents, old drafts): the same
        // write as the stage buttons (shopMoves.ts). Attention leaves only by a move.
        if (existing.shopStatus === "ATTENTION" && b.shopStatus && !b.draft) {
            return { response: NextResponse.json({ error: "Parked in Attention — move it to Start, Touchup, Draft or Ready." }, { status: 409 }) };
        }
        let status: ShopStatus | undefined = b.shopStatus;
        if (b.draft) {
            const move = stageMoveData(existing, b.draft === "save" ? "draft" : "ready", b.draft === "save" ? "Save as draft" : "Save as ready");
            Object.assign(data, move);
            status = move.shopStatus as ShopStatus;
        } else if (b.shopStatus && b.shopStatus !== "DRAFT" && existing.shopStatus === "DRAFT") {
            // Leaving Draft by a stage (Mark ready / Publish from an old tab).
            const kept = prepHistory(draftOf(existing), "stage change");
            data.shopDraftJson = kept ? (kept as unknown as Prisma.InputJsonValue) : Prisma.DbNull;
            data.shopDraftAt = null;
        }
        const shopStatus = nextShopStatus(existing.shopStatus, { status, listed: b.isListedInShop });
        // Out of the work stages → the Attention reason has been dealt with.
        if (existing.shopAttention && shopStatus !== "DRAFT" && shopStatus !== "ATTENTION" && shopStatus !== "TOUCHUP") {
            data.shopAttention = null;
            data.shopAttentionAt = null;
            data.shopAttentionBy = null;
        }
        data.shopStatus = shopStatus;
        // Hidden belongs to Published: a product that leaves it is shown again when re-published.
        const hidden = shopStatus === "PUBLISHED" && existing.shopHiddenAt ? { by: existing.shopHiddenBy, reason: existing.shopHiddenReason } : null;
        if (!hidden && existing.shopHiddenAt) Object.assign(data, NOT_HIDDEN);

        // Resolve listing + slug from the merged (request ∪ existing) state.
        const existingGallery = Array.isArray(existing.galleryJson)
            ? (existing.galleryJson as unknown[]).filter((x): x is string => typeof x === "string")
            : [];
        const [bands, rules, gaps] = await Promise.all([
            loadBarcodeBands(prismaWhereSaved()),
            loadShopPublishRules(prismaWhereSaved()),
            loadVariantAttrGaps([pid], prismaWhereSaved()),
        ]);
        const bundleOverride = (await loadBundleShopMap(prismaWhereSaved(), [pid], bands)).get(pid);
        const listing = resolveShopListing(
            {
                name: (data.name as string | undefined) ?? existing.name,
                sku: (data.sku as string | undefined) ?? existing.sku,
                // `!== undefined`, not `??`: a cleared image (null) must not fall back
                // to the saved one, or removing the last photo left the product listed.
                imageUrl: data.imageUrl !== undefined ? (data.imageUrl as string | null) : existing.imageUrl,
                galleryUrls: b.galleryUrls !== undefined ? b.galleryUrls : existingGallery,
                shopDescription:
                    b.shopDescription !== undefined ? b.shopDescription ?? null : existing.shopDescription,
                shopCategory:
                    b.shopCategory !== undefined ? b.shopCategory ?? null : existing.shopCategory,
                groupId: b.groupId !== undefined ? b.groupId ?? null : existing.groupId,
                brandId: b.brandId !== undefined ? b.brandId ?? null : existing.brandId,
                stock: bundleOverride
                    ? bundleOverride.stock
                    : b.stock !== undefined
                      ? b.stock ?? null
                      : existing.stock,
                allowBackorder:
                    b.allowBackorder !== undefined ? b.allowBackorder : existing.allowBackorder,
                weightGrams: bundleOverride
                    ? (bundleOverride.weightGrams ?? (b.weightGrams !== undefined ? b.weightGrams ?? null : existing.weightGrams))
                    : b.weightGrams !== undefined
                      ? b.weightGrams ?? null
                      : existing.weightGrams,
                savedSalePricePaise: bundleOverride ? null : existing.savedSalePricePaise,
                barcodeManualPaise: bundleOverride ? null : undefined,
                mrpPaise: bundleOverride
                    ? bundleOverride.mrpPaise
                    : b.mrpPaise !== undefined
                      ? b.mrpPaise ?? null
                      : existing.mrpPaise,
                effectiveSalePricePaise: bundleOverride
                    ? bundleOverride.pricePaise
                    : b.pricePaise !== undefined
                      ? b.pricePaise ?? null
                      : existing.effectiveSalePricePaise,
                slug: b.slug !== undefined ? b.slug?.trim() || null : existing.slug,
                variantAttrGaps: gaps.get(pid),
                // The checklist sent with this save (a tick / Not applicable) wins over the stored one.
                mustPhotoGaps: mustPhotoGaps(readPhotoChecklist(b.photoChecklist !== undefined ? b.photoChecklist : existing.photoChecklistJson)),
                hidden,
            },
            { status: shopStatus, bands, rules }
        );
        data.isListedInShop = listing.isListedInShop;
        data.slug = listing.slug;
        if (listing.slug) {
            const clash = await shopSlugClash(listing.slug, { kind: "product", id: pid });
            if (clash) return { response: NextResponse.json({ error: clash }, { status: 409 }) };
        }

        // Writes only inside the transaction — the heavy include read stays outside,
        // or its many round trips to a remote DB outlast Prisma's 5 s timeout (P2028).
        await prisma.$transaction(async (tx) => {
            await tx.invProduct.update({ where: { id: pid }, data, select: { id: true } });
            // Every photo is also a ProductMedia row — both written together, always.
            if (b.galleryUrls !== undefined || b.imageUrl !== undefined) {
                await syncShopMedia(tx, pid, productGalleryUrls(
                    b.galleryUrls !== undefined ? b.galleryUrls : existing.galleryJson,
                    data.imageUrl !== undefined ? (data.imageUrl as string | null) : existing.imageUrl,
                ));
            }
            if (b.collectionIds === undefined && b.categoryId === undefined) return;
            // Collections go through the one write path (productCollections.ts);
            // a lone categoryId moves the main one and keeps the extras.
            if (b.collectionIds !== undefined) await setProductCollections(tx, pid, b.collectionIds);
            else await syncMainCollections(tx, [pid]);
        }, MEDIA_TX);
        // Group / brand / warranty changed here → rebuild the stored name (server-side, same builder as everywhere).
        if (touchesName(b)) await regenerateProductNamesSafe({ ids: [pid] });
        // Same here — the replica still has the old row, and the page shows this answer.
        const named = await prismaWhereSaved().invProduct.findUniqueOrThrow({ where: { id: pid }, include: shopProductInclude });
        return { product: { ...invProductToAdmin(named, bands, bundleOverride), variantAttrGaps: gaps.get(pid) ?? [] } };
    } catch (e: unknown) {
        const conflict = prismaUniqueError(e, "SKU or slug already exists");
        if (conflict) return { response: conflict };
        return { response: handleApiError(e, "Failed to update product") };
    }
}
