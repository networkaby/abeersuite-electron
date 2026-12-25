import "server-only";
import { unstable_cache } from "next/cache";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { appSetting } from "@/shared/lib/settings/appSettings.server";
import { cloudinaryThumb } from "@/shared/lib/cloudinaryImage";
import { SHOP_3D_HAND_PHOTO_PX, SHOP_3D_LIST_PHOTO_PX, SHOP_3D_MAX_PIECES, SHOP_3D_REST, SHOP_3D_SECTIONS, SHOP_3D_SHELF_PHOTO_PX, SHOP_3D_TINY_PHOTO_PX } from "@/shared/lib/constants/shop3d";
import { shop3dOnShow } from "@/modules/external/shop3d/shop3dOnShow";
import { loadStorefrontProductsLive, STOREFRONT_PRODUCTS_TAG } from "@/shared/lib/shop/storefrontProducts";
import { productPath, type ShopProductPublic } from "@/shared/lib/shop/productPublic";
import { appProductPath } from "@/modules/external/shopApp/appPaths";
import { flatFront, isMainView, mediaView, packFaces } from "@/modules/ecommerce/lib/threeDReady";
import { cleanShop3DUrl, type Pack3D, type PackSide, type Product3D, type Section3D } from "@/modules/external/shop3d/engine";

export type Shop3DData = {
    assets: string;
    sections: Section3D[];
    products: Product3D[];
    /** Product page address by id — the website's or the app's. */
    links: Record<number, string>;
    /** Shop photos the 3D itself does not show, by product id: plain addresses, sized in the browser to keep the page small. */
    photos: Record<number, string[]>;
};

type SizeMm = Product3D["sizeMm"];
const all = (a?: number | null, b?: number | null, c?: number | null): SizeMm => (a && b && c ? [a, b, c] : null);

type Face = { url: string; corners: [number, number][] | null };
/** Plain photo addresses: the sized copies are made on reading, or a thousand products would not fit one saved answer. */
type Real = { sizeMm: SizeMm; pack: { box: boolean; longMm: number | null; faces: Partial<Record<PackSide, Face>> }; pieces: number; item: string | null };

const sized = (faces: Real["pack"]["faces"]): Pack3D["faces"] => Object.fromEntries(Object.entries(faces).map(([side, { url, corners }]) => [side, {
    url: cloudinaryThumb(url, SHOP_3D_HAND_PHOTO_PX), small: cloudinaryThumb(url, SHOP_3D_SHELF_PHOTO_PX), tiny: cloudinaryThumb(url, SHOP_3D_TINY_PHOTO_PX), corners,
}]));

/**
 * The products that can really stand in the 3D shop: 3D form filled, at least one piece
 * in stock, and a photo to show. A carton with its corners marked is a box; a pouch, card
 * or loose product, or a carton without corners, is one flat picture. Size: measured first, else the courier's parcel.
 */
const loadReal = unstable_cache(
    async (ids: number[]): Promise<[number, Real][]> => {
        const rows = await prisma.invProduct.findMany({
            where: { id: { in: ids }, stock: { gt: 0 }, threeD: { packType: { not: null } } },
            select: {
                id: true, stock: true, lengthCm: true, breadthCm: true, heightCm: true,
                threeD: {
                    select: { packType: true, packLengthMm: true, packWidthMm: true, packHeightMm: true, productLengthMm: true, productWidthMm: true, productHeightMm: true, sidesJson: true },
                },
                // Shop photos only: a private 3D photo has no public link.
                media: { where: { inShop: true, type: "PHOTO" }, orderBy: { sortOrder: "asc" }, select: { url: true, subject: true, side: true, corners: true } },
            },
        });
        return rows.flatMap(({ id, stock, lengthCm, breadthCm, heightCm, threeD: t, media }): [number, Real][] => {
            const photos = media.map((m) => ({ view: mediaView(m), url: m.url, corners: m.corners })), flat = flatFront(photos);
            if (!flat) return [];
            // Only a carton has six flat sides; a card or pouch drawn as a box would be wrong.
            const sides = t?.packType === "carton" ? packFaces(photos, t.sidesJson) : null, faces = sides ?? { front: flat };
            const productMm = all(t?.productLengthMm, t?.productWidthMm, t?.productHeightMm);
            const packMm = all(t?.packLengthMm, t?.packWidthMm, t?.packHeightMm)
                ?? all((lengthCm ?? 0) * 10, (breadthCm ?? 0) * 10, (heightCm ?? 0) * 10);
            return [[id, {
                // Out of its box, the product's own size counts.
                sizeMm: productMm ?? packMm,
                // Only a photo we know shows the product itself; a loose one is already out.
                item: flat.packed ? (photos.find((p) => isMainView(p.view))?.url ?? null) : null,
                pieces: Math.min(stock ?? 0, SHOP_3D_MAX_PIECES),
                pack: {
                    box: t?.packType === "carton" && flat.packed,
                    longMm: ((mm) => mm && Math.max(...mm))(flat.packed ? packMm : productMm ?? packMm),
                    faces: Object.fromEntries(Object.entries(faces).map(([side, f]) => [side, { url: f.url, corners: f.corners }])),
                },
            }]];
        });
    },
    ["shop:3d-real:4"], // raise the number when Real changes shape: an old saved list would break the page
    { revalidate: 300, tags: [STOREFRONT_PRODUCTS_TAG] },
);

const realOnes = async (wanted: ShopProductPublic[]) => new Map(await loadReal(wanted.map((p) => p.id).sort((a, b) => a - b)));

/** Does this product's page get "See it in the Walk-in Shop"? `list` = the whole live list the page already has. */
export async function standsIn3D(product: ShopProductPublic, list: ShopProductPublic[]): Promise<boolean> {
    return (await shop3dOnShow()) && (await realOnes(list)).has(product.id);
}

/**
 * Everything the 3D shop shows, from the same product list as the app (price live; pieces up to 5 minutes old).
 * Null = switched off (no address saved) or nothing to show; the page is a 404 then.
 */
export async function loadShop3D(surface: "web" | "app"): Promise<Shop3DData | null> {
    const assets = cleanShop3DUrl(await appSetting("SHOP_3D_URL"));
    if (!assets) return null;

    const list = await loadStorefrontProductsLive();
    const real = await realOnes(list), shown = list.filter((p) => real.has(p.id));
    if (!shown.length) return null;
    const shelfOf = (p: ShopProductPublic) => SHOP_3D_SECTIONS.find((s) => p.collections.includes(s.collection))?.title ?? SHOP_3D_REST;
    const sections = [...SHOP_3D_SECTIONS.map((s) => s.title), SHOP_3D_REST]
        .map((title) => ({ title, productIds: shown.filter((p) => shelfOf(p) === title).map((p) => p.id) }))
        .filter((s) => s.productIds.length);

    return {
        assets,
        sections,
        products: shown.map((p) => {
            const photo = p.galleryUrls[0] ?? p.imageUrl, { item, pack, ...made } = real.get(p.id)!;
            return {
                id: p.id,
                name: p.displayName,
                price: p.pricePaise / 100,
                mrp: p.mrpPaise == null ? null : p.mrpPaise / 100,
                photo: photo ? cloudinaryThumb(photo, SHOP_3D_LIST_PHOTO_PX) : null,
                ...made,
                pack: { ...pack, faces: sized(pack.faces) },
                item: item ? { tiny: cloudinaryThumb(item, SHOP_3D_TINY_PHOTO_PX), small: cloudinaryThumb(item, SHOP_3D_LIST_PHOTO_PX), large: cloudinaryThumb(item, SHOP_3D_HAND_PHOTO_PX) } : null,
                inBox: Object.entries(p.specs).find(([k]) => /^(in the box|package contents)$/i.test(k.trim()))?.[1].trim() || null,
                orderable: p.orderable,
                tags: [p.brand, p.category].filter((t): t is string => !!t),
            };
        }),
        photos: Object.fromEntries(shown.flatMap((p) => {
            const { item, pack } = real.get(p.id)!, seen = new Set([item, ...Object.values(pack.faces).map((f) => f.url)]), more = p.galleryUrls.filter((url) => !seen.has(url));
            return more.length ? [[p.id, more]] : [];
        })),
        links: Object.fromEntries(shown.map((p) => [p.id, surface === "app" ? appProductPath(p) : productPath(p)])),
    };
}
