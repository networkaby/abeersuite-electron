import "server-only";
import { unstable_cache } from "next/cache";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { appSetting } from "@/shared/lib/settings/appSettings.server";
import { cloudinaryThumb } from "@/shared/lib/cloudinaryImage";
import { SHOP_3D_HAND_PHOTO_PX, SHOP_3D_LIST_PHOTO_PX, SHOP_3D_MAX_PIECES, SHOP_3D_SECTIONS, SHOP_3D_SHELF_PHOTO_PX } from "@/shared/lib/constants/shop3d";
import { loadStorefrontProductsCached, STOREFRONT_PRODUCTS_TAG } from "@/shared/lib/shop/storefrontProducts";
import { productPath } from "@/shared/lib/shop/productPublic";
import { appProductPath } from "@/modules/external/shopApp/appPaths";
import { mediaView, packFaces } from "@/modules/ecommerce/lib/threeDReady";
import { cleanShop3DUrl, type Pack3D, type Product3D, type Section3D } from "@/modules/external/shop3d/engine";

export type Shop3DData = {
    assets: string;
    sections: Section3D[];
    products: Product3D[];
    /** Product page address by id — the website's or the app's. */
    links: Record<number, string>;
};

type SizeMm = Product3D["sizeMm"];
const all = (a?: number | null, b?: number | null, c?: number | null): SizeMm => (a && b && c ? [a, b, c] : null);

type Real = { sizeMm: SizeMm; pack: Pack3D; pieces: number; boxPhotos: string[] };

/**
 * The products that can really stand in the 3D shop: a box with its front ready (3D
 * form) and at least one piece in stock. Size: measured first, else the courier's parcel.
 */
const loadReal = unstable_cache(
    async (ids: number[]): Promise<[number, Real][]> => {
        const rows = await prisma.invProduct.findMany({
            // Only a carton has six flat sides; a card or pouch drawn as a box would be wrong.
            where: { id: { in: ids }, stock: { gt: 0 }, threeD: { packType: "carton" } },
            select: {
                id: true, stock: true, lengthCm: true, breadthCm: true, heightCm: true,
                threeD: {
                    select: { packLengthMm: true, packWidthMm: true, packHeightMm: true, productLengthMm: true, productWidthMm: true, productHeightMm: true, sidesJson: true },
                },
                // Shop photos only: a private 3D photo has no public link.
                media: { where: { inShop: true, subject: "BOX", type: "PHOTO" }, orderBy: { sortOrder: "asc" }, select: { url: true, subject: true, side: true, corners: true } },
            },
        });
        return rows.flatMap(({ id, stock, lengthCm, breadthCm, heightCm, threeD: t, media }): [number, Real][] => {
            const faces = packFaces(media.map((m) => ({ view: mediaView(m), url: m.url, corners: m.corners })), t?.sidesJson);
            if (!faces) return [];
            const packMm = all(t?.packLengthMm, t?.packWidthMm, t?.packHeightMm)
                ?? all((lengthCm ?? 0) * 10, (breadthCm ?? 0) * 10, (heightCm ?? 0) * 10);
            return [[id, {
                // Out of its box, the product's own size counts.
                sizeMm: all(t?.productLengthMm, t?.productWidthMm, t?.productHeightMm) ?? packMm,
                boxPhotos: media.map((m) => m.url),
                pieces: Math.min(stock ?? 0, SHOP_3D_MAX_PIECES),
                pack: {
                    longMm: packMm && Math.max(...packMm),
                    faces: Object.fromEntries(Object.entries(faces).map(([side, f]) => [side, {
                        url: cloudinaryThumb(f.url, SHOP_3D_HAND_PHOTO_PX), small: cloudinaryThumb(f.url, SHOP_3D_SHELF_PHOTO_PX), corners: f.corners,
                    }])),
                },
            }]];
        });
    },
    ["shop:3d-real:2"], // raise the number when Real changes shape: an old saved list would break the page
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
    const wanted = list.filter((p) => SHOP_3D_SECTIONS.some((s) => p.collections.includes(s.collection)));
    const real = new Map(await loadReal(wanted.map((p) => p.id).sort((a, b) => a - b)));
    const taken = new Set<number>();
    // A section with nothing ready keeps its shelves, empty.
    const sections = SHOP_3D_SECTIONS.map(({ title, collection }) => {
        const productIds = wanted.filter((p) => real.has(p.id) && !taken.has(p.id) && p.collections.includes(collection)).map((p) => p.id);
        productIds.forEach((id) => taken.add(id)); // a product in two collections stands on one shelf
        return { title, productIds };
    });
    if (taken.size === 0) return null;

    const shown = list.filter((p) => taken.has(p.id));
    return {
        assets,
        sections,
        products: shown.map((p) => {
            const photo = p.galleryUrls[0] ?? p.imageUrl, { boxPhotos, ...made } = real.get(p.id)!;
            // Some products have their box as the main photo: that is not what comes out of it.
            const item = p.galleryUrls.find((u) => !boxPhotos.includes(u));
            return {
                id: p.id,
                name: p.displayName,
                price: p.pricePaise / 100,
                mrp: p.mrpPaise == null ? null : p.mrpPaise / 100,
                photo: photo ? cloudinaryThumb(photo, SHOP_3D_LIST_PHOTO_PX) : null,
                item: item ? { small: cloudinaryThumb(item, SHOP_3D_LIST_PHOTO_PX), large: cloudinaryThumb(item, SHOP_3D_HAND_PHOTO_PX) } : null,
                ...made,
                inBox: Object.entries(p.specs).find(([k]) => /^(in the box|package contents)$/i.test(k.trim()))?.[1].trim() || null,
                orderable: p.orderable,
                tags: [p.brand, p.category].filter((t): t is string => !!t),
            };
        }),
        links: Object.fromEntries(shown.map((p) => [p.id, surface === "app" ? appProductPath(p) : productPath(p)])),
    };
}
