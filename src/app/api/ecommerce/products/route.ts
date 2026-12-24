import { prisma, prismaWhereSaved } from "@/shared/lib/prisma/prismaClient";
import { shopSlugClash } from "@/shared/lib/shop/shopSlug";
import { productGalleryUrls } from "@/shared/lib/shop/productPublic";
import { syncShopMedia } from "@/modules/ecommerce/lib/productMedia";
import { syncMainCollections } from "@/modules/inventory/lib/productCollections";
import { NextResponse } from "next/server";
import { requireAuth, requireModuleAccess } from "@/shared/lib/auth/permissions";
import { invProductToAdmin, draftOf, rowProblems } from "@/modules/ecommerce/lib/productAdmin";
import { nextShopStatus, resolveShopListing, SHOP_STATUSES } from "@/modules/ecommerce/lib/shopListing";
import { loadVariantAttrGaps } from "@/modules/ecommerce/lib/applyPublished";
import { loadBundleShopMap } from "@/modules/inventory/lib/bundlesServer";
import { loadBarcodeBands } from "@/shared/lib/shop/barcodeBands";
import { loadShopPublishRules } from "@/shared/lib/shop/publishRules";
import { prismaUniqueError } from "@/shared/lib/api";
import { z } from "zod";
import { validateRequest } from "@/shared/lib/api";
import { handleApiError } from "@/shared/lib/api";

const specsSchema = z.record(z.string(), z.string()).optional();

const createSchema = z.object({
    // inventory fields
    sku: z.string().trim().min(1).max(64),
    name: z.string().trim().min(1).max(500),
    unitId: z.coerce.number().int().positive(),
    categoryId: z.number().int().positive().nullish(),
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
    specs: specsSchema,
    stock: z.coerce.number().int().min(0).optional().nullable(),
    lowStockThreshold: z.coerce.number().int().min(0).optional(),
    weightGrams: z.coerce.number().int().min(0).max(1_000_000).optional().nullable(),
    lengthCm: z.coerce.number().int().min(0).max(1000).optional().nullable(),
    breadthCm: z.coerce.number().int().min(0).max(1000).optional().nullable(),
    heightCm: z.coerce.number().int().min(0).max(1000).optional().nullable(),
    isListedInShop: z.boolean().optional(),
    shopStatus: z.enum(SHOP_STATUSES).optional(),
    allowBackorder: z.boolean().optional(),
    isActive: z.boolean().optional(),
});

const productInclude = {
    category: { select: { name: true } },
    brand: { select: { name: true } },
    group: { select: { name: true } },
    codes: { select: { kind: true, value: true } },
    threeD: { select: { status: true } },
} as const;

export async function GET(req: Request) {
    const { response } = await requireAuth();
    if (response) return response;
    try {
        const { searchParams } = new URL(req.url);
        const q = searchParams.get("q")?.trim();
        const shopCategory = searchParams.get("category")?.trim();
        const bands = await loadBarcodeBands();
        const products = await prisma.invProduct.findMany({
            where: {
                ...(q ? {
                    OR: [
                        { name: { contains: q, mode: "insensitive" } },
                        { sku: { contains: q, mode: "insensitive" } },
                        { slug: { contains: q, mode: "insensitive" } },
                        { codes: { some: { value: { contains: q, mode: "insensitive" } } } },
                    ],
                } : {}),
                ...(shopCategory && shopCategory !== "all" ? { shopCategory } : {}),
            },
            include: productInclude,
            // Claude's notes (shopDraftJson) are read on the product's own page only.
            omit: { shopDraftJson: true },
            orderBy: [{ shopCategory: "asc" }, { id: "desc" }],
        });
        // Variant rule: what each product still lacks that a sibling has, so the
        // list can say "Pending — needs Colour".
        const gaps = await loadVariantAttrGaps(products.filter((p) => p.variantFamilyId != null).map((p) => p.id));
        const bundleMap = await loadBundleShopMap(prisma, products.map((p) => p.id), bands);
        // The "Set aside" tab (owner, 2026-11-20): ids only — the notes stay off the list.
        // Problems for the Shop status cell (owner, 2026-11-20): only rows in Attention or
        // with a set-aside problem read their notes — the rest of the list never does.
        const withProblems = await prisma.invProduct.findMany({
            where: { OR: [{ shopStatus: "ATTENTION" }, { shopDraftJson: { path: ["asideCount"], gt: 0 } }, { shopDraftJson: { path: ["noteCount"], gt: 0 } }] },
            select: { id: true, shopStatus: true, shopAttention: true, shopAttentionAt: true, shopDraftJson: true },
        });
        const problemsOf = new Map(withProblems.map((r) => [r.id, rowProblems(draftOf(r))]));
        return NextResponse.json(
            products.map((p) => {
                const problems = problemsOf.get(p.id) ?? [];
                return {
                    ...invProductToAdmin(p, bands, bundleMap.get(p.id)), variantAttrGaps: gaps.get(p.id) ?? [],
                    ...(problems.length && { problems }),
                    ...(problems.some((x) => x.aside) && { hasAsideProblems: true }),
                    ...(problems.some((x) => x.level === "note") && { hasStaffNotes: true }),
                };
            })
        );
    } catch (e) {
        return handleApiError(e, "Failed to list products");
    }
}

export async function POST(req: Request) {
    const { response } = await requireModuleAccess("e-commerce");
    if (response) return response;
    try {
        const { data, error } = await validateRequest(req, createSchema);
        if (error) return error;
        const b = data;
        const sku = b.sku.trim().toUpperCase();
        const existing = await prisma.invProduct.findUnique({ where: { sku } });
        if (existing) return NextResponse.json({ error: "SKU already exists" }, { status: 409 });

        const galleryJson = b.galleryUrls && b.galleryUrls.length > 0 ? b.galleryUrls : undefined;
        const specsJson = b.specs && Object.keys(b.specs).length > 0 ? b.specs : undefined;
        const imageUrl = b.imageUrl && b.imageUrl !== "" ? b.imageUrl : galleryJson?.[0] ?? null;

        // Auto-qualify / auto-slug. A new product has no saved sale price yet, so
        // the qualification price falls back to the effective price (pricePaise).
        const [bands, rules] = await Promise.all([loadBarcodeBands(prismaWhereSaved()), loadShopPublishRules(prismaWhereSaved())]);
        // Made on the shop's product form = someone is working on it: Draft.
        const shopStatus = nextShopStatus("UNPUBLISHED", { status: b.shopStatus, listed: b.isListedInShop });
        const listing = resolveShopListing(
            {
                name: b.name,
                sku,
                imageUrl,
                galleryUrls: galleryJson ?? [],
                shopDescription: b.shopDescription ?? null,
                shopCategory: b.shopCategory ?? null,
                groupId: b.groupId ?? null,
                brandId: b.brandId ?? null,
                stock: b.stock === undefined ? null : b.stock,
                allowBackorder: b.allowBackorder ?? false,
                weightGrams: b.weightGrams ?? null,
                savedSalePricePaise: null,
                mrpPaise: b.mrpPaise ?? null,
                effectiveSalePricePaise: b.pricePaise ?? null,
                slug: b.slug?.trim() || null,
            },
            { status: shopStatus, bands, rules }
        );

        if (listing.slug) {
            const clash = await shopSlugClash(listing.slug, { kind: "product" });
            if (clash) return NextResponse.json({ error: clash }, { status: 409 });
        }
        const p = await prisma.$transaction(async (tx) => {
            const made = await tx.invProduct.create({
                data: {
                    sku,
                    name: b.name,
                    unitId: b.unitId,
                    categoryId: b.categoryId ?? null,
                    groupId: b.groupId ?? null,
                    brandId: b.brandId ?? null,
                    warrantyTermId: b.warrantyTermId ?? null,
                    slug: listing.slug,
                    shopSubheading: b.shopSubheading ?? null,
                    shopDescription: b.shopDescription ?? null,
                    shopCategory: b.shopCategory ?? null,
                    // Boundary: ecommerce admin sends `pricePaise`; map to the renamed column.
                    effectiveSalePricePaise: b.pricePaise ?? null,
                    mrpPaise: b.mrpPaise ?? null,
                    shopBadge: b.shopBadge ?? null,
                    imageUrl,
                    galleryJson: galleryJson ?? undefined,
                    specsJson: specsJson ?? undefined,
                    stock: b.stock === undefined ? null : b.stock,
                    lowStockThreshold: b.lowStockThreshold ?? 5,
                    weightGrams: b.weightGrams ?? null,
                    lengthCm: b.lengthCm ?? null,
                    breadthCm: b.breadthCm ?? null,
                    heightCm: b.heightCm ?? null,
                    isListedInShop: listing.isListedInShop,
                    shopStatus,
                    allowBackorder: b.allowBackorder ?? false,
                    isActive: b.isActive ?? true,
                },
                include: productInclude,
            });
            await syncShopMedia(tx, made.id, productGalleryUrls(galleryJson, imageUrl));
            return made;
        });
        if (p.categoryId != null) await prisma.$transaction((tx) => syncMainCollections(tx, [p.id]));
        return NextResponse.json(invProductToAdmin(p, bands), { status: 201 });
    } catch (e: unknown) {
        const conflict = prismaUniqueError(e, "SKU or slug already exists");
        if (conflict) return conflict;
        return handleApiError(e, "Failed to create product");
    }
}
