import "server-only";
import { unstable_cache } from "next/cache";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { appSetting } from "@/shared/lib/settings/appSettings.server";
import { cloudinaryThumb } from "@/shared/lib/cloudinaryImage";
import { SHOP_3D_HAND_PHOTO_PX, SHOP_3D_SECTIONS, SHOP_3D_SHELF_PHOTO_PX } from "@/shared/lib/constants/shop3d";
import { loadStorefrontProductsCached, STOREFRONT_PRODUCTS_TAG } from "@/shared/lib/shop/storefrontProducts";
import { productPath } from "@/shared/lib/shop/productPublic";
import { appProductPath } from "@/modules/external/shopApp/appPaths";
import { cleanShop3DUrl, type Product3D, type Section3D } from "@/modules/external/shop3d/engine";

export type Shop3DData = {
    assets: string;
    sections: Section3D[];
    products: Product3D[];
    /** Product page address by id — the website's or the app's. */
    links: Record<number, string>;
};

type SizeMm = Product3D["sizeMm"];
const all = (a?: number | null, b?: number | null, c?: number | null): SizeMm => (a && b && c ? [a, b, c] : null);

/** Measured sizes first (3D readiness card), else the courier's parcel size. */
const loadSizes = unstable_cache(
    async (ids: number[]): Promise<[number, SizeMm][]> => {
        const rows = await prisma.invProduct.findMany({
            where: { id: { in: ids } },
            select: {
                id: true, lengthCm: true, breadthCm: true, heightCm: true,
                threeD: {
                    select: { packLengthMm: true, packWidthMm: true, packHeightMm: true, productLengthMm: true, productWidthMm: true, productHeightMm: true },
                },
            },
        });
        return rows.map(({ id, lengthCm, breadthCm, heightCm, threeD: t }) => [
            id,
            // The main photo shows the product itself, so its own size wins over the pack's.
            all(t?.productLengthMm, t?.productWidthMm, t?.productHeightMm)
                ?? all(t?.packLengthMm, t?.packWidthMm, t?.packHeightMm)
                ?? all((lengthCm ?? 0) * 10, (breadthCm ?? 0) * 10, (heightCm ?? 0) * 10),
        ]);
    },
    ["shop:3d-sizes"],
    { revalidate: 300, tags: [STOREFRONT_PRODUCTS_TAG] },
);

/**
 * Everything the 3D shop shows, from the same 5-minute product list as the app.
 * Null = switched off (no address saved) or nothing to show; the page is a 404 then.
 */
export async function loadShop3D(surface: "web" | "app"): Promise<Shop3DData | null> {
    const assets = cleanShop3DUrl(await appSetting("SHOP_3D_URL"));
    if (!assets) return null;

    const list = await loadStorefrontProductsCached();
    const taken = new Set<number>();
    const sections = SHOP_3D_SECTIONS.map(({ title, collection }) => {
        const productIds = list.filter((p) => !taken.has(p.id) && p.collections.includes(collection)).map((p) => p.id);
        productIds.forEach((id) => taken.add(id)); // a product in two collections stands on one shelf
        return { title, productIds };
    }).filter((s) => s.productIds.length > 0);
    if (sections.length === 0) return null;

    const shown = list.filter((p) => taken.has(p.id));
    const sizes = new Map(await loadSizes([...taken].sort((a, b) => a - b)));
    return {
        assets,
        sections,
        products: shown.map((p) => {
            const photo = p.galleryUrls[0] ?? p.imageUrl;
            return {
                id: p.id,
                name: p.displayName,
                price: p.pricePaise / 100,
                mrp: p.mrpPaise == null ? null : p.mrpPaise / 100,
                photo: photo ? cloudinaryThumb(photo, SHOP_3D_SHELF_PHOTO_PX) : null,
                photoLarge: photo ? cloudinaryThumb(photo, SHOP_3D_HAND_PHOTO_PX) : null,
                sizeMm: sizes.get(p.id) ?? null,
                orderable: p.orderable,
                tags: [p.brand, p.category].filter((t): t is string => !!t),
            };
        }),
        links: Object.fromEntries(shown.map((p) => [p.id, surface === "app" ? appProductPath(p) : productPath(p)])),
    };
}
